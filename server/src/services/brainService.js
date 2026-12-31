const Expense = require("../models/Expense");
const Sale = require("../models/Sale");
const { summarise } = require("./salesReportService");
const { summariseExpenses } = require("./expenseService");
const { buildProfit } = require("./profitService");
const { dayKey, periodRange, recentDays, roundMoney, startOfDay } = require("../utils/shopTime");

const DAY_MS = 24 * 60 * 60 * 1000;
const dayNumber = (key) => Math.round(startOfDay(key).getTime() / DAY_MS);
const percent = (part, whole) => Math.round((part / whole) * 100);

// ---- Expense leak detector ----

const HISTORY_DAYS = 120; // enough to know what a monthly bill usually costs
const MIN_EXTRA = 100; // smaller differences aren't worth the owner's time

// Expenses from the last 30 days that look paid twice, unusually high, or small but frequent.
// They are things to check, not proof that money was lost.
function findLeaks(expenses, now = new Date()) {
  const recentFrom = recentDays(30, now)[0];
  const leaks = [];
  const groups = new Map();
  for (const expense of [...expenses].sort((a, b) => a.date.localeCompare(b.date))) {
    const key = `${expense.category}|${expense.title.toLowerCase().replace(/\s+/g, " ").trim()}`;
    groups.set(key, [...(groups.get(key) || []), expense]);
  }

  for (const group of groups.values()) {
    const { title, category } = group.at(-1);
    const recent = group.filter((expense) => expense.date >= recentFrom);
    const repeats = group.filter((expense, i) => {
      const before = group.slice(0, i).findLast((other) => other.amount === expense.amount);
      return before && dayNumber(expense.date) - dayNumber(before.date) <= 3;
    });

    // Something bought every few days for the same price is a habit, not a double payment.
    if (repeats.length <= 2) {
      for (const expense of repeats.filter((other) => other.date >= recentFrom)) {
        leaks.push({ type: "duplicate", title, category, amount: expense.amount, date: expense.date, expenseId: String(expense._id) });
      }
    }
    if (category === "Stock purchase") continue; // rises with sales, so size says nothing

    if (recent.length >= 8 && category !== "Salaries") {
      leaks.push({ type: "frequent", title, category, times: recent.length, amount: roundMoney(recent.reduce((sum, e) => sum + e.amount, 0)) });
      continue;
    }
    const latest = recent.at(-1);
    const earlier = latest ? group.slice(0, group.indexOf(latest)) : [];
    if (earlier.length < 2) continue;
    const usual = roundMoney(earlier.reduce((sum, e) => sum + e.amount, 0) / earlier.length);
    if (latest.amount >= usual * 1.3 && latest.amount - usual >= MIN_EXTRA) {
      leaks.push({ type: "high", title, category, usual, paid: latest.amount, amount: roundMoney(latest.amount - usual), date: latest.date, expenseId: String(latest._id) });
    }
  }

  const rank = { duplicate: 0, high: 1, frequent: 2 };
  return leaks.sort((a, b) => rank[a.type] - rank[b.type] || b.amount - a.amount).slice(0, 8);
}

async function getLeaks(now = new Date()) {
  const from = recentDays(HISTORY_DAYS, now)[0];
  return findLeaks(await Expense.find({ date: { $gte: from } }).select("title category amount date").lean(), now);
}

// ---- Risk radar ----

// Each check gives high, medium, low, or unknown when there is too little data to judge.
function findRisks({ products, forecast, sales, monthSales, previousSales, profit }, now = new Date()) {
  const risks = [];
  const add = (id, title, page, level, detail) => risks.push({ id, title, page, level, detail });
  const day = Number(dayKey(now).slice(8));

  if (forecast.items.length > 0) {
    const known = forecast.items.filter((item) => item.perDay !== null);
    const out = known.filter((item) => item.status === "out");
    const soon = known.filter((item) => item.status === "soon");
    const names = [...out, ...soon].slice(0, 3).map((item) => item.name).join(", ");
    const title = "Running out of stock";
    if (known.length === 0) add("stock", title, "Planner", "unknown", "Needs 7 days on sale and 3 sales of a product");
    else if (out.length + soon.length === 0) add("stock", title, "Planner", "low", "Everything that sells regularly lasts more than a week");
    else {
      const urgent = out.length > 0 || soon.some((item) => item.daysLeft <= 3);
      add("stock", title, "Planner", urgent ? "high" : "medium", `${names} ${out.length > 0 ? "out of stock or ending" : "ending"} within a week`);
    }
  }

  const { netProfit, revenue, complete } = profit;
  if (revenue === 0 && profit.operatingExpenses === 0) add("profit", "Making a loss", "Expenses", "unknown", "No sales or expenses this month yet");
  else if (!complete) add("profit", "Making a loss", "Products", "unknown", `Add the cost price of ${profit.missingCost.slice(0, 3).join(", ")}`);
  else if (netProfit < 0) {
    // Rent and salaries often fall on the first days, before the month's sales come in.
    add("profit", "Making a loss", "Expenses", day < 10 ? "medium" : "high", day < 10 ? "Costs are above sales so far. It is early in the month" : "Costs are above sales this month");
  } else {
    const margin = percent(netProfit, revenue);
    add("profit", "Making a loss", "Expenses", margin < 5 ? "medium" : "low", `You keep ${margin}% of this month's sales as profit`);
  }

  if (day < 7 || previousSales.revenue === 0) {
    add("trend", "Falling sales", "Sales", "unknown", day < 7 ? "Compared after the first week of the month" : "No sales last month to compare with");
  } else {
    const drop = percent(previousSales.revenue - monthSales.revenue, previousSales.revenue);
    add("trend", "Falling sales", "Sales", drop >= 25 ? "high" : drop >= 10 ? "medium" : "low",
      drop > 0 ? `Down ${drop}% compared with ${previousSales.label}` : drop < 0 ? `Up ${-drop}% compared with ${previousSales.label}` : `Same as ${previousSales.label}`);
  }

  if (sales.sales < 10) add("depend", "Depending on one item", "Sales", "unknown", "Needs 10 sales in 30 days");
  else {
    const [top] = sales.byProduct;
    const share = percent(top.revenue, sales.revenue);
    add("depend", "Depending on one item", "Sales", share >= 75 ? "high" : share >= 50 ? "medium" : "low", `${top.name} brings in ${share}% of sales`);
  }

  const worth = new Map(products.map((p) => [String(p._id), p.costPrice ?? p.price]));
  const valueOf = (items) => items.reduce((sum, item) => sum + item.quantity * worth.get(item.productId), 0);
  const settled = forecast.items.filter((item) => item.days >= 30);
  const total = valueOf(settled);
  if (total > 0) {
    const share = percent(valueOf(settled.filter((item) => item.unitsSold === 0)), total);
    add("idle", "Money stuck in stock", "Planner", share >= 60 ? "high" : share >= 30 ? "medium" : "low", `${share}% of stock value had no sales in 30 days`);
  }

  const rank = { high: 0, medium: 1, low: 2, unknown: 3 };
  return risks.sort((a, b) => rank[a.level] - rank[b.level]);
}

// ---- Daily briefing ----

// `firstSaleAt` is the earliest sale in the last 30 days, so a new shop's average isn't diluted.
function buildBriefing({ today, yesterday, spentYesterday, sales, firstSaleAt, risks, leaks }, now = new Date()) {
  const days = firstSaleAt ? dayNumber(dayKey(now)) - dayNumber(dayKey(new Date(firstSaleAt))) : 0;
  const average = days >= 7 ? roundMoney((sales.revenue - today.revenue) / days) : null;
  return {
    date: dayKey(now),
    today: { revenue: today.revenue, sales: today.sales },
    yesterday: {
      revenue: yesterday.revenue,
      sales: yesterday.sales,
      spent: spentYesterday.total,
      top: yesterday.byProduct[0]?.name || null,
      change: average ? percent(yesterday.revenue - average, average) : null,
    },
    highRisks: risks.filter((risk) => risk.level === "high").map((risk) => risk.title),
    leaks: leaks.length,
  };
}

async function getBriefing(risks, sales, now = new Date()) {
  const [today, yesterday, spentYesterday, first, leaks] = await Promise.all([
    summarise("today", now),
    summarise("yesterday", now),
    summariseExpenses("yesterday", undefined, now),
    Sale.findOne({ cancelledAt: null, soldAt: { $gte: periodRange("last30", now).from } }).sort({ soldAt: 1 }).select("soldAt").lean(),
    getLeaks(now),
  ]);
  return buildBriefing({ today, yesterday, spentYesterday, sales, firstSaleAt: first?.soldAt, risks, leaks }, now);
}

// ---- What-if for the whole business ----

// Changes are percentages. They are the owner's assumptions; only the arithmetic is done here.
function simulate(sales, expenses, { price = 0, volume = 0, expense = 0 }) {
  const now = buildProfit(sales, expenses);
  const base = { label: sales.label, price, volume, expense };
  if (sales.sales === 0) return { ...base, status: "noSales" };
  if (!now.complete) return { ...base, status: "noCost", missingCost: now.missingCost };

  const revenue = now.revenue * (1 + price / 100) * (1 + volume / 100);
  const cost = now.costOfGoods * (1 + volume / 100);
  const spent = now.operatingExpenses * (1 + expense / 100);
  // The part of each rupee of sales left after paying for the goods
  const kept = revenue > 0 ? (revenue - cost) / revenue : 0;
  const then = { revenue: roundMoney(revenue), cost: roundMoney(cost), expenses: roundMoney(spent), net: roundMoney(revenue - cost - spent) };
  return {
    ...base,
    status: "ok",
    now: { revenue: now.revenue, cost: now.costOfGoods, expenses: now.operatingExpenses, net: now.netProfit },
    then,
    difference: roundMoney(then.net - now.netProfit),
    // Sales needed to cover every cost. null when the goods earn nothing.
    breakEven: kept > 0 ? Math.ceil(roundMoney(spent / kept)) : null,
  };
}

// A whole month holds one rent and one round of salaries. A new business uses its last 30 days.
async function getSimulation(changes) {
  let period = "lastMonth";
  let sales = await summarise(period);
  if (sales.sales === 0) {
    period = "last30";
    sales = await summarise(period);
  }
  return simulate(sales, await summariseExpenses(period), changes);
}

module.exports = { findLeaks, getLeaks, findRisks, buildBriefing, getBriefing, simulate, getSimulation };
