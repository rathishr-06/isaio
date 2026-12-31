const { rupees } = require("./questionService");
const { dayKey } = require("../utils/shopTime");

// Turns ideas and risks into recommendations the owner can decide on.
// Everything here is a fixed rule. The AI model has no part in it.

const SEVERITIES = ["critical", "high", "medium", "low"];
const rank = (severity) => SEVERITIES.indexOf(severity);

// `ignored` is what happens if nothing is done, `found` is the rule that raised it,
// and `restDays` is how long it stays away after the owner turns it down or handles it.
const TYPES = {
  order: { severity: "high", page: "Planner", restDays: 3, found: "Stock lasts 7 days or less at the speed it sold in the last 30 days." },
  belowCost: { severity: "high", page: "Products", restDays: 30, ignored: "Every sale keeps losing money.", found: "The selling price is lower than the cost price, and it sold in the last 30 days." },
  duplicate: { severity: "high", page: "Expenses", restDays: 60, ignored: "You may have paid twice, or your profit may show too low.", found: "The same expense and amount was entered twice within 3 days." },
  high: { severity: "medium", page: "Expenses", restDays: 30, ignored: "The higher bill may become the usual one.", found: "The latest bill is at least 30% above the average of earlier ones." },
  rise: { severity: "medium", page: "Expenses", restDays: 30, ignored: "The extra spending keeps coming out of your profit.", found: "This category is at least 20% above the same days of last month." },
  idle: { severity: "medium", page: "Products", restDays: 30, ignored: "Your money stays stuck in stock, and it may get old.", found: "It is in stock and has been on sale for 30 days without a single sale." },
  price: { severity: "medium", page: "Planner", restDays: 30, ignored: "Nothing gets worse. You keep earning little on each sale.", found: "It sells often, and the price is less than 18% above the cost." },
  cost: { severity: "medium", page: "Products", restDays: 7, ignored: "Your profit can't be calculated.", found: "It was sold in the last 30 days without a cost price." },
  quietDay: { severity: "low", page: "Sales", restDays: 30, ignored: "Nothing gets worse. That day stays slow.", found: "This weekday sells clearly less than the others over the last four weeks." },
  pair: { severity: "low", page: "Sales", restDays: 30, ignored: "Nothing gets worse. You may miss some extra sales.", found: "The two are on the same bill much more often than chance would explain." },
  promote: { severity: "low", page: "Sales", restDays: 30, ignored: "Nothing gets worse. You may miss some extra profit.", found: "It earns the most per unit among items sold on at least 10 bills." },
  frequent: { severity: "low", page: "Expenses", restDays: 30, ignored: "Small payments keep adding up unnoticed.", found: "The same expense was entered 8 times or more in 30 days." },
  "risk-profit": { page: "Expenses", restDays: 7, ignored: "The business has to be run from savings or loans.", found: "This month's sales are compared with the cost of goods and expenses." },
  "risk-trend": { page: "Sales", restDays: 7, ignored: "Lower sales make it harder to cover rent and salaries.", found: "This month's sales are compared with the same days of last month." },
  "risk-depend": { page: "Sales", restDays: 30, ignored: "A problem with this one item would hurt the whole business.", found: "One item brings in half of the last 30 days' sales or more." },
};

const RISK_ADVICE = {
  profit: { title: "Improve this month's profit", how: "Start with items sold below cost, then your largest expenses." },
  trend: { title: "Win back falling sales", how: "Check whether your best sellers ran out, then bring back regular customers with an offer." },
  depend: { title: "Depend less on one item", how: "Give your next best sellers a better place and mention them at billing." },
};

const wholeRupee = (value) => Math.ceil(Math.round(value * 100) / 100);

// The one change the app may make for this idea, or null when only the owner can act.
function actionFor(idea, product) {
  if (idea.type === "duplicate" && idea.expenseId) {
    return { kind: "deleteExpense", target: idea.expenseId, name: idea.expenseTitle, from: idea.amount };
  }
  if (!product) return null;
  const base = { target: String(product._id), name: product.name };
  if (idea.type === "order") return { ...base, kind: "addStock", from: product.quantity, suggested: idea.products[0].order };

  const { price, costPrice } = product;
  if (costPrice == null) return null;
  const suggested = {
    belowCost: wholeRupee(costPrice * 1.05), // 5% above cost
    price: idea.newPrice,
    idle: Math.max(wholeRupee(price * 0.9), costPrice), // 10% off, but never at a loss
  }[idea.type];
  return suggested > 0 && suggested !== price ? { ...base, kind: "setPrice", from: price, suggested, atLeast: costPrice } : null;
}

function evidenceFor(idea, product, sold) {
  const rows = [];
  const add = (label, value) => value != null && rows.push({ label, value: String(value) });
  if (product) {
    if (product.type !== "service") add("In stock", product.quantity);
    add("Sold in 30 days", sold?.units ?? 0);
    add("Selling price", rupees(product.price));
    add("Cost price", product.costPrice == null ? "Not entered" : rupees(product.costPrice));
  }
  if (idea.type === "order") {
    const [item] = idea.products;
    add("Sells a day", item.perDay);
    add("Days left", item.daysLeft);
    add("Order cost", item.orderCost == null ? null : rupees(item.orderCost));
  }
  if (idea.expenseCategory) add("Expense category", idea.expenseCategory);
  return rows;
}

function severityOf(idea) {
  const runsOutNow = idea.type === "order" && (idea.products[0].status === "out" || idea.products[0].daysLeft <= 1);
  return runsOutNow ? "critical" : TYPES[idea.type].severity;
}

// Stays the same for the same problem, however its figures move
function keyFor(idea, month) {
  if (idea.expenseId) return `${idea.type}:${idea.expenseId}`;
  if (idea.type === "rise") return `rise:${idea.expenseCategory}:${month}`;
  if (idea.type === "quietDay") return `quietDay:${idea.weekday}`;
  if (idea.type === "cost") return "cost";
  return `${idea.type}:${idea.products.map((product) => product.productId).sort().join("+")}`;
}

function buildRecommendations({ ideas, risks, products, sales }, now = new Date()) {
  const month = dayKey(now).slice(0, 7);
  const byId = new Map(products.map((product) => [String(product._id), product]));
  const sold = new Map(sales.byProduct.map((row) => [row.productId, row]));

  const fromIdeas = ideas.map((idea) => {
    const { page, ignored, found } = TYPES[idea.type];
    const id = idea.products.length === 1 ? idea.products[0].productId : null;
    const product = id && byId.get(id);
    return {
      key: keyFor(idea, month),
      type: idea.type,
      severity: severityOf(idea),
      title: idea.title,
      why: idea.why,
      how: idea.how,
      // For an order the idea already says what is lost by waiting.
      gain: idea.type === "order" ? "" : idea.gain,
      amount: idea.amount,
      amountLabel: idea.amountLabel,
      page,
      ignored: idea.type === "order" ? `You could miss about ${rupees(idea.amount)} of sales in a week.` : ignored,
      found,
      evidence: evidenceFor(idea, product, sold.get(id)),
      action: actionFor(idea, product),
    };
  });

  // Running out and idle stock are left out, because each product already has its own recommendation.
  const fromRisks = risks
    .filter((risk) => RISK_ADVICE[risk.id] && ["high", "medium"].includes(risk.level))
    .map((risk) => {
      const type = `risk-${risk.id}`;
      const { page, ignored, found } = TYPES[type];
      const severity = risk.id === "profit" && risk.level === "high" ? "critical" : risk.level;
      return { key: `${type}:${month}`, type, severity, ...RISK_ADVICE[risk.id], why: `${risk.detail}.`, gain: "", amount: 0, amountLabel: "", page, ignored, found, evidence: [], action: null };
    });

  return [...fromIdeas, ...fromRisks].sort((a, b) => rank(a.severity) - rank(b.severity) || b.amount - a.amount);
}

// Leaves out what is already being handled, or was decided a short while ago.
// Something turned down comes back early if it has become more serious.
function stillOpen(recommendations, decisions, now = new Date()) {
  return recommendations.filter(
    (item) =>
      !decisions.some((decision) => {
        if (decision.open && decision.key === item.key) return true;
        if (!decision.hideUntil || decision.hideUntil <= now) return false;
        if (decision.key === item.key) return rank(item.severity) >= rank(decision.severity);
        return decision.covers.includes(item.key);
      }),
  );
}

module.exports = { TYPES, buildRecommendations, stillOpen };
