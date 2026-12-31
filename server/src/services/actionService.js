const mongoose = require("mongoose");
const AuditEntry = require("../models/AuditEntry");
const Decision = require("../models/Decision");
const Expense = require("../models/Expense");
const Product = require("../models/Product");
const StockMovement = require("../models/StockMovement");
const { findRisks } = require("./brainService");
const { loadIdeas } = require("./ideasService");
const { rupees } = require("./questionService");
const { TYPES, buildRecommendations, stillOpen } = require("./recommendationService");
const { changeStock, cleanReason } = require("./stockService");
const { roundMoney } = require("../utils/shopTime");

const DAY_MS = 24 * 60 * 60 * 1000;
const STUCK_MS = 60 * 1000; // no action takes this long, so the server must have stopped midway
const HISTORY_LIMIT = 50;
const TRIAL_DAYS = 14; // time to see how a new price sells before suggesting another

class ActionError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const units = (value) => `${value.toLocaleString("en-IN")} unit${value === 1 ? "" : "s"}`;

// ---- The only changes the Action Center can make ----
// `check` returns the approved value or refuses it. `run` works inside a transaction and changes
// nothing if the record moved on since it was approved. `verify` reads the saved result back.

const ACTIONS = {
  setPrice: {
    check(value, { from, atLeast }, type) {
      const price = typeof value === "number" ? roundMoney(value) : NaN;
      if (!(price > 0) || price > 1e9) throw new ActionError(400, "Enter a price above zero");
      if (price === from) throw new ActionError(400, "That is already the price");
      if (price < atLeast || (type === "belowCost" && price === atLeast)) {
        throw new ActionError(400, `Enter a price above the cost of ${rupees(atLeast)}`);
      }
      return price;
    },
    describe: ({ name, from, value }) => `Change the price of ${name} from ${rupees(from)} to ${rupees(value)}`,
    async run({ target, name, from, value }, session) {
      const product = await Product.findOneAndUpdate({ _id: target, price: from }, { price: value }, { session, returnDocument: "after" });
      if (!product) throw new ActionError(409, `${name} was changed or deleted in the meantime`);
      return `Price of ${name} changed from ${rupees(from)} to ${rupees(value)}`;
    },
    verify: ({ target, value }) => Product.exists({ _id: target, price: value }),
  },
  addStock: {
    waits: true, // the goods have to arrive first
    check(value) {
      if (!Number.isSafeInteger(value) || value <= 0 || value > 1e6) throw new ActionError(400, "Enter a whole number of units above zero");
      return value;
    },
    describe: ({ name, value }) => `Order ${units(value)} of ${name}`,
    async run({ target, name, value }, session, decision) {
      const product = await changeStock({ productId: target, change: value, type: "add", reason: "Approved order arrived", decision }, session);
      if (!product) throw new ActionError(409, `${name} no longer exists`);
      return `${units(value)} of ${name} added. Stock is now ${product.quantity.toLocaleString("en-IN")}`;
    },
    verify: ({ target, value }, decision) => StockMovement.exists({ decision, product: target, change: value }),
  },
  deleteExpense: {
    check: () => undefined,
    describe: ({ name, from }) => `Delete the second entry of ${name}, ${rupees(from)}`,
    async run({ target, name, from }, session) {
      const expense = await Expense.findOneAndDelete({ _id: target, amount: from }, { session });
      if (!expense) throw new ActionError(409, `${name} was changed or deleted in the meantime`);
      // Everything needed to enter it again
      return `Deleted ${expense.title}, ${rupees(expense.amount)}, ${expense.category}, dated ${expense.date}`;
    },
    verify: async ({ target }) => !(await Expense.exists({ _id: target })),
  },
};

const record = (decision, event, detail, user, session) =>
  AuditEntry.create([{ decision, event, detail: detail.slice(0, 500), user: user?._id ?? null, userName: user?.name ?? "" }], { session });

// ---- Reading ----

// Finishes the story of anything a server restart cut short.
async function settle(now) {
  const stuck = await Decision.find({ status: { $in: ["approved", "executed"] }, updatedAt: { $lt: new Date(now.getTime() - STUCK_MS) } });
  for (const decision of stuck) {
    if (decision.status === "executed") await confirm(decision);
    else await fail(decision, "The server stopped before this was carried out, so nothing was changed");
  }
}

async function loadOpen(now) {
  const { facts, ideas } = await loadIdeas(now);
  const decisions = await Decision.find({ $or: [{ open: true }, { hideUntil: { $gt: now } }] }).lean();
  return stillOpen(buildRecommendations({ ...facts, ideas, risks: findRisks(facts, now) }, now), decisions, now);
}

async function getActionCenter(now = new Date()) {
  await settle(now);
  const [recommendations, waiting, decided] = await Promise.all([
    loadOpen(now),
    Decision.find({ status: "waiting" }).sort({ createdAt: 1 }).lean(),
    Decision.find({ status: { $ne: "waiting" } }).sort({ updatedAt: -1 }).limit(HISTORY_LIMIT).lean(),
  ]);
  const entries = await AuditEntry.find({ decision: { $in: [...waiting, ...decided].map(({ _id }) => _id) } }).sort({ createdAt: 1, _id: 1 }).lean();
  const present = ({ _id, title, why, severity, status, action, result, updatedAt }) => ({
    id: String(_id),
    title,
    why,
    severity,
    status,
    action: action?.kind ? { kind: action.kind, name: action.name, value: action.value } : null,
    result,
    updatedAt,
    steps: entries
      .filter((entry) => entry.decision.equals(_id))
      .map(({ event, detail, userName, createdAt }) => ({ event, detail, by: userName || "App", at: createdAt })),
  });
  return { recommendations, waiting: waiting.map(present), history: decided.map(present) };
}

// ---- Deciding ----

async function findOpen(key, now) {
  const found = typeof key === "string" && (await loadOpen(now)).find((item) => item.key === key);
  // The browser only names a recommendation. What it does is always worked out here.
  if (!found) throw new ActionError(409, "This has changed or was already decided. The list is now up to date");
  return found;
}

async function save(fields, event, detail, user) {
  try {
    return await mongoose.connection.transaction(async (session) => {
      const [decision] = await Decision.create([fields], { session });
      await record(decision._id, event, detail, user, session);
      return decision;
    });
  } catch (error) {
    if (error.code === 11000) throw new ActionError(409, "This is already being handled");
    throw error;
  }
}

async function approve({ key, value, from }, user, now = new Date()) {
  const { type, severity, title, why, action } = await findOpen(key, now);
  if (!action) throw new ActionError(400, "The app can't do this one for you. Mark it as done once you have handled it");
  if (action.kind === "setPrice" && from !== action.from) throw new ActionError(409, "The price changed since you opened this page. Check it again");
  const kind = ACTIONS[action.kind];
  const approved = { ...action, value: kind.check(value, action, type) };
  const decision = await save(
    { key, type, severity, title, why, action: approved, status: kind.waits ? "waiting" : "approved", open: true },
    "approved",
    kind.describe(approved),
    user,
  );
  return kind.waits ? decision : execute(decision, user, now);
}

// The change, its status and its audit line are saved together, or not at all.
async function execute(decision, user, now, value = decision.action.value) {
  const { kind, target } = decision.action;
  let executed;
  try {
    executed = await mongoose.connection.transaction(async (session) => {
      const claimed = await Decision.findOneAndUpdate(
        { _id: decision._id, open: true },
        {
          status: "executed",
          open: false,
          "action.value": value,
          ...(kind === "setPrice" && { covers: [`price:${target}`, `idle:${target}`], hideUntil: new Date(now.getTime() + TRIAL_DAYS * DAY_MS) }),
        },
        { session, returnDocument: "after" },
      );
      if (!claimed) throw new ActionError(409, "This was already carried out or cancelled");
      claimed.result = await ACTIONS[kind].run(claimed.action, session, claimed._id);
      await claimed.save({ session });
      await record(claimed._id, "executed", claimed.result, user, session);
      return claimed;
    });
  } catch (error) {
    // An order keeps waiting, so the owner can try again or cancel it.
    if (decision.status === "waiting") throw error;
    if (!(error instanceof ActionError)) console.error("Carrying out an action failed:", error.message);
    return fail(decision, error instanceof ActionError ? `${error.message}, so nothing was changed` : "Something went wrong, so nothing was changed");
  }
  return confirm(executed);
}

// Reads the saved result back. Only then is the action called done.
async function confirm(decision) {
  const right = await ACTIONS[decision.action.kind].verify(decision.action, decision._id);
  const status = right ? "done" : "failed";
  const saved = await Decision.findOneAndUpdate({ _id: decision._id, status: "executed" }, { status }, { returnDocument: "after" });
  if (!saved) return Decision.findById(decision._id);
  await record(decision._id, right ? "verified" : "failed", right ? "Checked in the database" : "The change could not be found when it was checked");
  return saved;
}

async function fail(decision, reason) {
  const saved = await Decision.findOneAndUpdate({ _id: decision._id, open: true }, { status: "failed", open: false, result: reason }, { returnDocument: "after" });
  if (!saved) return Decision.findById(decision._id);
  await record(decision._id, "failed", reason);
  return saved;
}

// Turning something down, or marking it as handled outside the app
async function close(status, { key, note }, user, now = new Date()) {
  const { type, severity, title, why } = await findOpen(key, now);
  const result = cleanReason(note);
  const hideUntil = new Date(now.getTime() + TYPES[type].restDays * DAY_MS);
  return save({ key, type, severity, title, why, status, result, hideUntil }, status, result, user);
}
const reject = (body, user, now) => close("rejected", body || {}, user, now);
const resolve = (body, user, now) => close("resolved", body || {}, user, now);

async function findWaiting(id) {
  const decision = mongoose.isObjectIdOrHexString(id) ? await Decision.findOne({ _id: id, status: "waiting" }) : null;
  if (!decision) throw new ActionError(409, "This order was already received or cancelled");
  return decision;
}

// The number that arrived can differ from the number ordered.
async function receive(id, value, user, now = new Date()) {
  const decision = await findWaiting(id);
  return execute(decision, user, now, ACTIONS.addStock.check(value));
}

async function cancel(id, note, user) {
  await findWaiting(id);
  const result = cleanReason(note);
  return mongoose.connection.transaction(async (session) => {
    const saved = await Decision.findOneAndUpdate({ _id: id, open: true }, { status: "cancelled", open: false, result }, { session, returnDocument: "after" });
    if (!saved) throw new ActionError(409, "This order was already received or cancelled");
    await record(saved._id, "cancelled", result, user, session);
    return saved;
  });
}

module.exports = { ActionError, getActionCenter, approve, reject, resolve, receive, cancel };
