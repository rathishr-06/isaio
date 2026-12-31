const express = require("express");
const Product = require("../models/Product");
const { getBusinessMetrics } = require("../services/metricsService");
const { summarise } = require("../services/salesReportService");
const { listEmployees, summariseStaff } = require("../services/employeeService");
const { summariseExpenses } = require("../services/expenseService");
const { getLeaks, getSimulation } = require("../services/brainService");
const { getIdeas, pickIdeas } = require("../services/ideasService");
const { getPlanner, buildWhatIf } = require("../services/plannerService");
const { buildProfit } = require("../services/profitService");
const { asksAboutTables, hideNames, understand, analyse } = require("../services/questionService");
const { summariseCustomers } = require("../services/customerService");
const { summariseOrders } = require("../services/supplierService");
const { summariseOpenOrders } = require("../services/orderService");
const { summariseAppointments } = require("../services/appointmentService");
const { summariseMembers } = require("../services/subscriptionService");
const { modulesFor, hasModule, sellsPlans, takesAppointments } = require("../config/businessTypes");
const { findTopic, prepare, suggestQuestions } = require("../services/topicService");
const localModel = require("../services/localModelService");

const router = express.Router();
const MAX_QUESTION_LENGTH = 500;
// The app helps run clinics and pharmacies. It never gives medical advice.
const MEDICAL = /\b(dosages?|doses?|diagnos\w*|prescribe\w*|symptoms?|side[ -]effects?|overdose|contraindicat\w*)\b/i;
const MODEL_TIMEOUT_MS = 60000;

// Topics about parts of the app this business doesn't have.
function unusedTopics(business) {
  const unused = [];
  if (!sellsPlans(business)) unused.push("memberships");
  if (!takesAppointments(business)) unused.push("appointments");
  if (!hasModule(business, "suppliers")) unused.push("suppliers");
  return unused;
}

router.get("/status", async (req, res) => {
  res.json({ success: true, data: await localModel.getStatus() });
});

// Called when the assistant opens, so the first question is quick. Only the small model is
// loaded here: the one that writes explanations needs about 2 GB, so it waits until it is used.
router.post("/warmup", (req, res) => {
  prepare().catch((error) => console.error("AI warm-up failed:", error.message));
  res.status(202).json({ success: true });
});

// Replies with one JSON object per line:
// {type:"answer",text}      exact answer from the database, sent straight away
// {type:"suggestions",questions}  other questions they may have meant, when the topic was not clear
// {type:"ideas",ideas}      ideas worked out from the figures, with the reason for each
// {type:"explaining"}       the local model has started writing about the first idea
// {type:"explanation",text} the model's explanation, only if it passed every check
// {type:"done"}, or {type:"error",message}
router.post("/ask", async (req, res) => {
  const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";

  if (!question || question.length > MAX_QUESTION_LENGTH) {
    return res.status(400).json({
      success: false,
      message: `Enter a question of up to ${MAX_QUESTION_LENGTH} characters`,
    });
  }

  if (MEDICAL.test(question)) {
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    const text = "I can't help with diagnosis, medicines or treatment. Please ask a doctor or pharmacist. I can answer about your business: sales, expenses, stock and staff.";
    return res.end(`${JSON.stringify({ type: "answer", text })}\n${JSON.stringify({ type: "done" })}\n`);
  }

  let metrics;
  let products;
  let employees;
  try {
    [metrics, products, employees] = await Promise.all([
      getBusinessMetrics(),
      Product.find().select("name type category price costPrice quantity lowStockThreshold createdAt").sort({ name: 1 }).lean(),
      listEmployees(),
    ]);
  } catch (error) {
    console.error("Reading business data failed:", error.message);
    return res.status(500).json({ success: false, message: "Could not read your business data" });
  }

  // Stop the model when the user leaves or it takes too long.
  const closed = new AbortController();
  res.on("close", () => closed.abort());
  const signal = AbortSignal.any([closed.signal, AbortSignal.timeout(MODEL_TIMEOUT_MS)]);

  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  const send = (event) => {
    if (!res.destroyed) res.write(`${JSON.stringify(event)}\n`);
  };

  // The model only picks the topic. The figures always come from the database.
  let topic = null;
  let otherTopics = [];
  try {
    const found = await findTopic(hideNames(question, products, employees), signal);
    topic = found.topic;
    otherTopics = found.others;
  } catch (error) {
    // Without the model, understand() goes by the words in the question.
    if (!closed.signal.aborted) console.error("Finding the topic failed:", error.message);
  }
  const understood = understand(question, products, employees, topic);
  if (hasModule(req.auth.business, "orders") && asksAboutTables(question)) understood.intent = "tables";
  // These are read from the question's own words, so there is nothing to be unsure about.
  const suggestions = ["tables", "simulate", "whatIf"].includes(understood.intent)
    ? []
    : suggestQuestions(otherTopics, unusedTopics(req.auth.business));
  let sales;
  let expenses;
  let previous;
  let staff;
  let advice; // planner, leak or what-if results, only when asked for
  try {
    [sales, expenses, staff] = await Promise.all([
      summarise(understood.period),
      summariseExpenses(understood.period, understood.expenseCategory),
      summariseStaff(understood.period),
    ]);
    if (["attention", "forecast", "briefing", "risks"].includes(understood.intent)) advice = await getPlanner();
    if (understood.intent === "advice") advice = { ideas: pickIdeas(await getIdeas(), understood) };
    if (understood.intent === "customers") {
      const module = modulesFor(req.auth.business).find(({ id }) => id === "customers");
      advice = { customers: module ? await summariseCustomers(understood.period) : null, word: module?.label.slice(0, -1).toLowerCase() };
    }
    if (understood.intent === "tables") advice = { tables: await summariseOpenOrders() };
    if (understood.intent === "appointments") advice = { appointments: takesAppointments(req.auth.business) ? await summariseAppointments() : null };
    if (understood.intent === "memberships") advice = { members: sellsPlans(req.auth.business) ? await summariseMembers() : null };
    if (understood.intent === "suppliers") {
      advice = { orders: hasModule(req.auth.business, "suppliers") ? await summariseOrders(understood.period) : null };
    }
    if (understood.intent === "leaks") advice = await getLeaks();
    if (understood.intent === "simulate") advice = await getSimulation(understood.changes);
    if (understood.intent === "whatIf") {
      const recent = await summarise("last30");
      advice = understood.products.map((product) => buildWhatIf(product, recent, understood.newPrice(product.price)));
    }
    if (understood.intent === "compareMonths") {
      const [lastSales, lastExpenses] = await Promise.all([
        summarise("lastMonthSoFar"),
        summariseExpenses("lastMonthSoFar"),
      ]);
      previous = { sales: lastSales, expenses: lastExpenses, profit: buildProfit(lastSales, lastExpenses) };
    }
  } catch (error) {
    console.error("Reading figures failed:", error.message);
    send({ type: "error", message: "Could not read your business data" });
    return res.end();
  }

  const { answer, suggest } = analyse(
    understood,
    metrics,
    products,
    sales,
    expenses,
    buildProfit(sales, expenses),
    previous,
    staff,
    advice,
  );
  send({ type: "answer", text: answer });
  if (suggestions.length > 0) send({ type: "suggestions", questions: suggestions });

  // The answer is already on screen, so a problem from here on never hides it.
  try {
    const ideas = suggest ? advice?.ideas || pickIdeas(await getIdeas(), understood) : [];
    if (ideas.length > 0) {
      send({ type: "ideas", ideas: ideas.map(({ id, title, why, how, gain, amount, amountLabel }) => ({ id, title, why, how, gain, amount, amountLabel })) });
    }
    // Only someone asking for advice waits for the model.
    if (ideas.length > 0 && understood.advice && !closed.signal.aborted) {
      const [first] = ideas;
      const about = first.products.map((product) => product.name);
      const others = products.map((product) => product.name).filter((name) => !about.includes(name));
      send({ type: "explaining" });
      const text = await localModel.explain(question, first, others, signal);
      if (text) send({ type: "explanation", text });
    }
  } catch (error) {
    if (!closed.signal.aborted) console.error("Adding ideas failed:", error.message);
  }

  send({ type: "done" });
  res.end();
});

module.exports = router;
