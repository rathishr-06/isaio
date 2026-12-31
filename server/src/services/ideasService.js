const Sale = require("../models/Sale");
const { getLeaks } = require("./brainService");
const { buildWhatIf, loadFacts } = require("./plannerService");
const { rupees } = require("./questionService");
const { periodRange, roundMoney, startOfDay, dayKey } = require("../utils/shopTime");

// Every idea comes from a rule below and carries the figures that led to it.
// The AI model only explains ideas from this list. It never adds its own.

const MIN_ORDERS = 10; // fewer sales than this in 30 days could be chance
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MRP_NOTE = "If it already sells at MRP, ask your supplier for a lower price instead.";

// ---- Figures only the ideas need ----

// How many bills held both items
const countPairs = (from) =>
  Sale.aggregate([
    { $match: { cancelledAt: null, soldAt: { $gte: from }, "items.1": { $exists: true } } },
    { $project: { a: "$items.product", b: "$items.product" } },
    { $unwind: "$a" },
    { $unwind: "$b" },
    { $match: { $expr: { $lt: ["$a", "$b"] } } },
    { $group: { _id: { a: "$a", b: "$b" }, bills: { $sum: 1 } } },
    { $match: { bills: { $gte: MIN_ORDERS } } },
    { $sort: { bills: -1 } },
    { $limit: 200 },
  ]);

// Revenue of each finished day in the last four weeks
const dailyRevenue = (from, to) =>
  Sale.aggregate([
    { $match: { cancelledAt: null, soldAt: { $gte: from, $lt: to } } },
    { $group: { _id: { $dateToString: { date: "$soldAt", format: "%Y-%m-%d", timezone: "+05:30" } }, revenue: { $sum: "$total" } } },
  ]);

// ---- Rules ----

function pairIdea(pairs, sales, products) {
  const listed = new Set(products.map((product) => String(product._id)));
  // Items deleted since they were sold can't be suggested.
  const sold = new Map(sales.byProduct.filter((row) => listed.has(row.productId)).map((row) => [row.productId, row]));
  let best = null;
  for (const { _id, bills } of pairs) {
    const a = sold.get(String(_id.a));
    const b = sold.get(String(_id.b));
    if (!a || !b) continue;
    // Read from the rarer item: "most people who buy tea also take sugar".
    const [lead, other] = a.orders <= b.orders ? [a, b] : [b, a];
    const share = bills / lead.orders;
    // How much more often than two unrelated items would meet on a bill
    const lift = (bills * sales.sales) / (a.orders * b.orders);
    if (share >= 0.35 && lift >= 1.5 && (!best || lift > best.lift)) best = { lead, other, bills, lift };
  }
  if (!best) return [];
  const { lead, other, bills } = best;
  return [
    {
      type: "pair",
      level: 3,
      topics: ["sales", "profit"],
      products: [lead, other],
      title: `Sell ${lead.name} and ${other.name} together`,
      why: `${bills} of the ${lead.orders} bills with ${lead.name} also had ${other.name}.`,
      how: "Keep them side by side, or make a small combo pack.",
      gain: "Customers already want both, so more of them may take the second one.",
    },
  ];
}

function quietDayIdea(days) {
  const byWeekday = WEEKDAYS.map(() => []);
  for (const { _id, revenue } of days) byWeekday[new Date(`${_id}T00:00:00Z`).getUTCDay()].push(revenue);
  const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;

  let quietest = null;
  byWeekday.forEach((list, index) => {
    if (list.length < 3) return; // closed that day, or too new to say
    const others = byWeekday.filter((_, i) => i !== index).flat();
    if (others.length < 12) return;
    const average = mean(list);
    const usual = mean(others);
    if (average <= usual * 0.8 && (!quietest || average < quietest.average)) quietest = { day: WEEKDAYS[index], average, usual };
  });
  if (!quietest) return [];
  const [average, usual] = [Math.round(quietest.average), Math.round(quietest.usual)];
  return [
    {
      type: "quietDay",
      weekday: quietest.day,
      level: 2,
      topics: ["sales"],
      products: [],
      title: `Run an offer on ${quietest.day}s`,
      why: `${quietest.day} is your slowest day, with about ${rupees(average)} of sales. Other days have about ${rupees(usual)}.`,
      how: "Tell regular customers about it the day before.",
      gain: `Bringing one ${quietest.day} up to a usual day adds about ${rupees(usual - average)}.`,
      amount: usual - average,
      amountLabel: `less each ${quietest.day}`,
    },
  ];
}

function buildIdeas({ products, forecast, sales, monthExpenses, previousExpenses, leaks, pairs, days }, now = new Date()) {
  const ideas = [];
  const sold = new Map(sales.byProduct.map((row) => [row.productId, row]));
  const named = (product) => ({ productId: String(product._id), name: product.name, category: product.category });
  const regular = products
    .map((product) => ({ product, row: sold.get(String(product._id)) }))
    .filter(({ row }) => row && row.orders >= MIN_ORDERS);

  const urgent = forecast.items.filter((item) => item.order > 0 && ["out", "soon"].includes(item.status));
  for (const item of urgent) {
    const left = item.status === "out" ? "It is out of stock" : item.daysLeft === 0 ? "It runs out today" : `Only ${item.quantity} left, enough for about ${item.daysLeft} day${item.daysLeft === 1 ? "" : "s"}`;
    ideas.push({
      type: "order",
      level: 1,
      topics: ["sales", "stock", "profit"],
      products: [item],
      title: `Order ${item.order.toLocaleString("en-IN")} ${item.name}`,
      why: `${left}, and it sells about ${item.perDay} a day.`,
      how: `Call the supplier today. This lasts about ${forecast.cover} days. If it spoils quickly, order less, more often.`,
      gain: `If it runs out, you could miss about ${rupees(item.atRisk)} of sales in a week.`,
      amount: item.atRisk,
      amountLabel: "sales at risk in 7 days",
    });
  }

  for (const product of products) {
    const row = sold.get(String(product._id));
    if (!row || product.costPrice == null || product.price >= product.costPrice) continue;
    ideas.push({
      type: "belowCost",
      level: 1,
      topics: ["price", "profit"],
      products: [named(product)],
      title: `Stop selling ${product.name} at a loss`,
      why: `You pay ${rupees(product.costPrice)} and sell it for ${rupees(product.price)}.`,
      how: `Price it above ${rupees(product.costPrice)}. ${MRP_NOTE}`,
      gain: `Each sale loses you ${rupees(roundMoney(product.costPrice - product.price))} today, so selling more only adds to the loss.`,
      amount: roundMoney((product.costPrice - product.price) * row.units),
      amountLabel: "lost in 30 days",
    });
  }

  for (const leak of leaks) {
    const base = { topics: ["expenses", "profit"], products: [], expenseCategory: leak.category, expenseId: leak.expenseId, expenseTitle: leak.title, amount: leak.amount };
    if (leak.type === "duplicate") {
      ideas.push({ ...base, type: "duplicate", level: 1, title: `Check if ${leak.title} was paid twice`, why: `The same ${rupees(leak.amount)} was entered twice within 3 days.`, how: "If it was, ask for the money back. If it was typed twice, delete one entry.", gain: `If it was paid twice, you get ${rupees(leak.amount)} back.`, amountLabel: "to check" });
    } else if (leak.type === "high") {
      ideas.push({ ...base, type: "high", level: 2, title: `Ask why ${leak.title} cost more`, why: `You paid ${rupees(leak.paid)}. It is usually about ${rupees(leak.usual)}.`, how: "Compare the last two bills before you pay the next one.", gain: `Going back to the usual bill saves about ${rupees(leak.amount)}.`, amountLabel: "more than usual" });
    } else {
      ideas.push({ ...base, type: "frequent", level: 3, expenseId: `${leak.category}|${leak.title.toLowerCase().trim()}`, title: `Set a monthly limit for ${leak.title}`, why: `${leak.times} small payments in 30 days add up to ${rupees(leak.amount)}.`, how: "Decide one amount for the month and note each payment against it.", gain: "Small payments are easy to miss, but they come out of your profit.", amountLabel: "in 30 days" });
    }
  }

  // A category already explained by one of its own bills isn't repeated.
  const explained = new Set(leaks.map((leak) => leak.category));
  for (const { category, total } of monthExpenses.byCategory) {
    const before = previousExpenses.byCategory.find((row) => row.category === category)?.total || 0;
    if (category === "Stock purchase" || explained.has(category) || before === 0 || total - before < 100 || total < before * 1.2) continue;
    ideas.push({
      type: "rise",
      level: 2,
      topics: ["expenses", "profit"],
      products: [],
      expenseCategory: category,
      title: `Bring down ${category} spending`,
      why: `You spent ${rupees(total)} this month, against ${rupees(before)} ${previousExpenses.label === "last month" ? "" : "in "}${previousExpenses.label}.`,
      how: "Look at each bill in this category and question the ones that grew.",
      gain: `Going back to the earlier level saves about ${rupees(roundMoney(total - before))} a month.`,
      amount: roundMoney(total - before),
      amountLabel: "more this month",
    });
  }

  for (const item of forecast.items) {
    if (item.days < 30 || item.unitsSold > 0 || item.quantity <= 0) continue;
    const { costPrice, price } = products.find((product) => String(product._id) === item.productId);
    ideas.push({
      type: "idle",
      level: 2,
      topics: ["sales", "stock", "profit"],
      products: [item],
      title: `Clear ${item.name} with an offer`,
      why: `${item.quantity} in stock and none sold in 30 days.`,
      how: costPrice != null && costPrice < price ? `You can go down to ${rupees(costPrice)} without a loss.` : "Offer it with something that sells every day.",
      gain: `Selling it frees about ${rupees(roundMoney(item.quantity * (costPrice ?? price)))} for items that do sell.`,
      amount: roundMoney(item.quantity * (costPrice ?? price)),
      amountLabel: "stuck in stock",
    });
  }

  // A small rise on the thin-margin item where it helps most
  const rises = regular
    .filter(({ product }) => product.costPrice > 0 && product.price > product.costPrice && product.price < product.costPrice * 1.18)
    .map(({ product }) => buildWhatIf(product, sales, Math.ceil(product.price * 1.03), 0, now))
    .filter((result) => result.status === "ok" && result.difference > 0)
    .sort((a, b) => b.difference - a.difference);
  if (rises.length > 0) {
    const [best] = rises;
    ideas.push({
      type: "price",
      level: 2,
      topics: ["price", "profit"],
      products: [named(products.find((product) => String(product._id) === best.productId))],
      newPrice: best.newPrice,
      title: `Try ${best.name} at ${rupees(best.newPrice)}`,
      why: `It earns only ${rupees(best.margin)} on each ${rupees(best.price)} sale. At the new price you can lose ${best.units - best.breakEvenUnits} of ${best.units} sales and still earn as much.`,
      how: `Change it for two weeks and watch the sales. ${MRP_NOTE}`,
      gain: `If sales stay the same, you earn ${rupees(best.difference)} more in 30 days.`,
      amount: best.difference,
      amountLabel: "more in 30 days, if sales stay the same",
    });
  }

  ideas.push(...quietDayIdea(days), ...pairIdea(pairs, sales, products));

  // Pushing something that is about to run out would only empty the shelf sooner.
  const short = new Set(urgent.map((item) => item.productId));
  const [star] = regular
    .filter(({ product, row }) => product.costPrice != null && row.profit > 0 && product.price > product.costPrice && !short.has(String(product._id)))
    .map(({ product }) => ({ product, each: roundMoney(product.price - product.costPrice) }))
    .sort((a, b) => b.each - a.each);
  if (star && regular.length > 1) {
    ideas.push({
      type: "promote",
      level: 4,
      topics: ["sales", "profit"],
      products: [named(star.product)],
      title: `Suggest ${star.product.name} to more customers`,
      why: `Each one earns you ${rupees(star.each)}, the most among your regular sellers.`,
      how: "Ask staff to mention it at billing, and keep it where people can see it.",
      gain: `Selling 10 more would earn you ${rupees(roundMoney(star.each * 10))}.`,
      amount: roundMoney(star.each * 10),
      amountLabel: "for every 10 more sold",
    });
  }

  const missing = sales.byProduct.filter((row) => products.some((p) => String(p._id) === row.productId && p.costPrice == null));
  if (missing.length > 0) {
    ideas.push({
      type: "cost",
      level: 3,
      topics: ["profit", "price"],
      products: missing,
      title: "Add the missing cost prices",
      why: `${missing.slice(0, 3).map((row) => row.name).join(", ")} sold without one, so nobody can tell if they make money.`,
      how: "Set them where you list what you sell.",
      gain: "After that, the app can show which items really make money.",
    });
  }

  return ideas
    .map((idea, index) => ({ amount: 0, amountLabel: "", ...idea, id: `${idea.type}-${index}` }))
    .sort((a, b) => a.level - b.level || b.amount - a.amount);
}

// Plain questions get one extra idea, and only of these kinds.
const KINDS = {
  customers: ["quietDay", "pair", "promote", "idle"],
  slowSellers: ["idle"],
  restock: ["order"],
  topSellers: ["promote", "pair"],
  sales: ["quietDay", "pair", "promote"],
  profit: ["belowCost", "price", "cost"],
};

// Keeps the ideas that fit the question. An empty list is better than an idea about something else.
function pickIdeas(ideas, { intent, topic = intent === "expenses" ? "expenses" : undefined, products = [], category, expenseCategory }) {
  const kinds = topic === "customers" ? KINDS.customers : KINDS[intent];
  let fitting = ideas;
  if (products.length > 0) {
    const ids = products.map((product) => String(product._id));
    fitting = ideas.filter((idea) => idea.products.some((product) => ids.includes(product.productId)));
  } else if (category) {
    fitting = ideas.filter((idea) => idea.products.some((product) => product.category === category));
  } else if (expenseCategory) {
    fitting = ideas.filter((idea) => idea.expenseCategory === expenseCategory);
  } else if (kinds) {
    fitting = ideas.filter((idea) => kinds.includes(idea.type));
  } else if (topic) {
    fitting = ideas.filter((idea) => idea.topics.includes(topic));
  }
  const most = { advice: 3, expenses: 3, overview: 2, product: 2 }[intent] ?? 1;
  // One of each kind first, so three ideas aren't all "order this".
  const firsts = fitting.filter((idea, i) => fitting.findIndex((other) => other.type === idea.type) === i);
  return [...firsts, ...fitting.filter((idea) => !firsts.includes(idea))].slice(0, most);
}

async function loadIdeas(now = new Date()) {
  const today = startOfDay(dayKey(now));
  const [facts, leaks, pairs, days] = await Promise.all([
    loadFacts(),
    getLeaks(now),
    countPairs(periodRange("last30", now).from),
    dailyRevenue(new Date(today.getTime() - 28 * 24 * 60 * 60 * 1000), today),
  ]);
  return { facts, ideas: buildIdeas({ ...facts, leaks, pairs, days }, now) };
}

const getIdeas = async (now) => (await loadIdeas(now)).ideas;

module.exports = { buildIdeas, pickIdeas, loadIdeas, getIdeas };
