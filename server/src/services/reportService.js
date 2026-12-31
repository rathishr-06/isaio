const Expense = require("../models/Expense");
const PurchaseOrder = require("../models/PurchaseOrder");
const Sale = require("../models/Sale");
const { summariseExpenses } = require("./expenseService");
const { STOCK_PURCHASE, buildProfit } = require("./profitService");
const { summarise } = require("./salesReportService");
const { dayKey, isRealDate, periodRange, roundMoney } = require("../utils/shopTime");

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS = 1100; // about 3 years
const DAILY_UP_TO = 62; // longer reports go month by month
const TIMEZONE = "Asia/Kolkata";

class ReportError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function readRange({ from, to } = {}, now) {
  const real = (value) => typeof value === "string" && isRealDate(value);
  if (!real(from) || !real(to)) throw new ReportError(400, "Choose a start and an end date");
  if (from > to) throw new ReportError(400, "The start date must be before the end date");
  if (to > dayKey(now)) throw new ReportError(400, "The end date can't be in the future");
  const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
  if (days > MAX_DAYS) throw new ReportError(400, "Choose 3 years or less");
  const byDay = days <= DAILY_UP_TO;
  const allDays = Array.from({ length: days }, (_, i) => new Date(Date.parse(from) + i * DAY_MS).toISOString().slice(0, 10));
  const { from: start, to: end } = periodRange({ from, to });
  return {
    from,
    to,
    byDay,
    keys: byDay ? allDays : [...new Set(allDays.map((day) => day.slice(0, 7)))], // none is skipped, even without records
    format: byDay ? "%Y-%m-%d" : "%Y-%m",
    during: { $gte: start, $lt: end },
  };
}

// A report is figures plus tables. Each column says how to show its values, so the page,
// the download and the printout all come from the same data.
const column = (key, label, type = "text") => ({ key, label, type });
const stat = (label, value, type = "money", note = "") => ({ label, value, type, note });
const table = (title, columns, rows, total) => ({ title, columns, rows, ...(total && { total }) });
const sum = (rows, key) => roundMoney(rows.reduce((total, row) => total + row[key], 0));
const share = (part, whole) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
const whenColumn = (range) => column("when", range.byDay ? "Day" : "Month", range.byDay ? "day" : "month");
const plural = (count, noun) => `${count.toLocaleString("en-IN")} ${noun}${count === 1 ? "" : "s"}`;

// Sales for each day or month, with what the sold items cost
async function salesOverTime(range) {
  const rows = await Sale.aggregate([
    { $match: { cancelledAt: null, soldAt: range.during } },
    {
      $project: {
        total: 1,
        units: 1,
        when: { $dateToString: { date: "$soldAt", format: range.format, timezone: TIMEZONE } },
        cost: { $sum: { $map: { input: "$items", in: { $multiply: [{ $ifNull: ["$$this.unitCost", 0] }, "$$this.quantity"] } } } },
        unknown: { $size: { $filter: { input: "$items", cond: { $eq: [{ $ifNull: ["$$this.unitCost", null] }, null] } } } },
      },
    },
    {
      $group: { _id: "$when", revenue: { $sum: "$total" }, sales: { $sum: 1 }, units: { $sum: "$units" }, cost: { $sum: "$cost" }, unknown: { $sum: "$unknown" } },
    },
  ]);
  const found = new Map(rows.map((row) => [row._id, row]));
  return range.keys.map((when) => {
    const { revenue = 0, sales = 0, units = 0, cost = 0, unknown = 0 } = found.get(when) || {};
    return { when, revenue: roundMoney(revenue), sales, units, cost: unknown > 0 ? null : roundMoney(cost) };
  });
}

async function expensesOverTime(range, match = {}) {
  const rows = await Expense.aggregate([
    { $match: { date: { $gte: range.from, $lte: range.to }, ...match } },
    { $group: { _id: { $substrBytes: ["$date", 0, range.byDay ? 10 : 7] }, total: { $sum: "$amount" }, count: { $sum: 1 } } },
  ]);
  const found = new Map(rows.map((row) => [row._id, row]));
  return range.keys.map((when) => ({ when, total: roundMoney(found.get(when)?.total || 0), count: found.get(when)?.count || 0 }));
}

async function salesReport(range) {
  const [totals, series, people, [cancelled]] = await Promise.all([
    summarise(range),
    salesOverTime(range),
    Sale.aggregate([
      { $match: { cancelledAt: null, soldAt: range.during } },
      { $sort: { soldAt: 1 } },
      { $group: { _id: "$employee", name: { $last: "$employeeName" }, sales: { $sum: 1 }, revenue: { $sum: "$total" } } },
      { $sort: { revenue: -1 } },
    ]),
    Sale.aggregate([
      { $match: { cancelledAt: { $ne: null }, soldAt: range.during } },
      { $group: { _id: null, count: { $sum: 1 }, total: { $sum: "$total" } } },
    ]),
  ]);
  const { revenue, sales, units, byProduct } = totals;
  const categories = new Map();
  for (const row of byProduct) {
    const category = categories.get(row.category) || { name: row.category, units: 0, revenue: 0 };
    categories.set(row.category, { ...category, units: category.units + row.units, revenue: roundMoney(category.revenue + row.revenue) });
  }
  const withShare = (rows) => rows.map((row) => ({ ...row, share: share(row.revenue, revenue) }));
  const money = [column("units", "Units", "number"), column("revenue", "Revenue", "money"), column("share", "Share", "percent")];
  const overall = { units, revenue, share: revenue > 0 ? 100 : 0 };
  return {
    stats: [
      stat("Revenue", revenue),
      stat("Sales", sales, "number", "Completed sales"),
      stat("Units sold", units, "number"),
      stat("Average sale", sales ? roundMoney(revenue / sales) : null),
    ],
    notes: cancelled ? [`${plural(cancelled.count, "cancelled sale")} worth ₹${roundMoney(cancelled.total).toLocaleString("en-IN")} left out.`] : [],
    tables: [
      table(
        range.byDay ? "By day" : "By month",
        [whenColumn(range), column("sales", "Sales", "number"), column("units", "Units", "number"), column("revenue", "Revenue", "money")],
        series.map(({ when, sales: count, units: sold, revenue: earned }) => ({ when, sales: count, units: sold, revenue: earned })),
        { sales, units, revenue },
      ),
      table("By product or service", [column("name", "Item"), column("category", "Category"), ...money], withShare(byProduct.map(({ name, category, units: sold, revenue: earned }) => ({ name, category, units: sold, revenue: earned }))), overall),
      table("By category", [column("name", "Category"), ...money], withShare([...categories.values()].sort((a, b) => b.revenue - a.revenue)), overall),
      table(
        "By staff",
        [column("name", "Sold by"), column("sales", "Sales", "number"), column("revenue", "Revenue", "money"), column("share", "Share", "percent")],
        withShare(people.map((person) => ({ name: person._id ? person.name : "No staff name", sales: person.sales, revenue: roundMoney(person.revenue) }))),
        { sales, revenue, share: overall.share },
      ),
    ],
  };
}

async function profitReport(range) {
  const [sales, expenses, series, spending] = await Promise.all([
    summarise(range),
    summariseExpenses(range),
    salesOverTime(range),
    expensesOverTime(range, { category: { $ne: STOCK_PURCHASE } }),
  ]);
  const profit = buildProfit(sales, expenses);
  const { revenue, costOfGoods, grossProfit, operatingExpenses, netProfit, missingCost, stockPurchases } = profit;
  const notes = [];
  if (!profit.complete) {
    const names = missingCost.slice(0, 3).join(", ") + (missingCost.length > 3 ? ` and ${missingCost.length - 3} more` : "");
    notes.push(`Profit can't be calculated for all of this period. No cost price is set for ${names}.`);
  }
  if (stockPurchases > 0) notes.push(`₹${stockPurchases.toLocaleString("en-IN")} of stock purchases is left out. That cost counts when the items sell.`);
  return {
    stats: [
      stat("Revenue", revenue),
      stat("Gross profit", grossProfit, "money", "Revenue minus cost of items sold"),
      stat("Expenses", operatingExpenses, "money", "Without stock purchases"),
      stat(netProfit < 0 ? "Net loss" : "Net profit", netProfit === null ? null : Math.abs(netProfit), "money", netProfit !== null && revenue > 0 ? `${share(Math.abs(netProfit), revenue)}% of revenue` : ""),
    ],
    notes,
    tables: [
      table(
        range.byDay ? "By day" : "By month",
        [whenColumn(range), column("revenue", "Revenue", "money"), column("cost", "Cost of items", "money"), column("expenses", "Expenses", "money"), column("net", "Net profit", "money")],
        series.map(({ when, revenue: earned, cost }, i) => ({
          when,
          revenue: earned,
          cost,
          expenses: spending[i].total,
          net: cost === null ? null : roundMoney(earned - cost - spending[i].total),
        })),
        { revenue, cost: costOfGoods, expenses: operatingExpenses, net: netProfit },
      ),
      table(
        "Gross profit by product or service",
        [column("name", "Item"), column("units", "Units", "number"), column("revenue", "Revenue", "money"), column("cost", "Cost", "money"), column("profit", "Gross profit", "money"), column("margin", "Margin", "percent")],
        sales.byProduct
          .map((row) => ({
            name: row.name,
            units: row.units,
            revenue: row.revenue,
            cost: row.profit === null ? null : row.cost,
            profit: row.profit,
            margin: row.profit === null || row.revenue === 0 ? null : Math.round((row.profit / row.revenue) * 1000) / 10,
          }))
          .sort((a, b) => (b.profit ?? -Infinity) - (a.profit ?? -Infinity) || a.name.localeCompare(b.name)),
        { units: sales.units, revenue, cost: costOfGoods, profit: grossProfit, margin: grossProfit === null || revenue === 0 ? null : Math.round((grossProfit / revenue) * 1000) / 10 },
      ),
    ],
  };
}

async function expenseReport(range) {
  const [totals, series, entries] = await Promise.all([
    summariseExpenses(range),
    expensesOverTime(range),
    Expense.find({ date: { $gte: range.from, $lte: range.to } }).select("title category amount date description").sort({ date: 1, _id: 1 }).lean(),
  ]);
  const stock = totals.byCategory.find((row) => row.category === STOCK_PURCHASE)?.total || 0;
  const [largest] = totals.largest;
  return {
    stats: [
      stat("Total spent", totals.total, "money", plural(totals.count, "expense")),
      stat("Stock purchases", stock),
      stat("Other expenses", roundMoney(totals.total - stock)),
      stat("Largest expense", largest?.amount ?? null, "money", largest?.title || ""),
    ],
    notes: [],
    tables: [
      table(
        "By category",
        [column("name", "Category"), column("count", "Expenses", "number"), column("total", "Amount", "money"), column("share", "Share", "percent")],
        totals.byCategory.map(({ category, count, total }) => ({ name: category, count, total, share: share(total, totals.total) })),
        { count: totals.count, total: totals.total, share: totals.total > 0 ? 100 : 0 },
      ),
      table(range.byDay ? "By day" : "By month", [whenColumn(range), column("count", "Expenses", "number"), column("total", "Amount", "money")], series, { count: totals.count, total: totals.total }),
      table(
        "Every expense",
        [column("date", "Date", "day"), column("title", "Title"), column("category", "Category"), column("description", "Details"), column("amount", "Amount", "money")],
        entries.map(({ date, title, category, description, amount }) => ({ date, title, category, description: description || "", amount })),
        { amount: totals.total },
      ),
    ],
  };
}

// Orders count on the day they were received, at what really arrived.
async function purchaseReport(range) {
  const orders = await PurchaseOrder.find({ status: "received", closedAt: range.during }).sort({ closedAt: 1, _id: 1 }).lean();
  const total = sum(orders, "total");
  const group = (rows, id) => {
    const found = new Map();
    for (const row of rows) found.set(id(row), [...(found.get(id(row)) || []), row]);
    return [...found.values()];
  };
  const suppliers = group(orders, (order) => String(order.supplier)).map((list) => ({ name: list.at(-1).supplierName, orders: list.length, total: sum(list, "total"), share: share(sum(list, "total"), total) }));
  const items = orders.flatMap((order) => order.items.filter((item) => item.received > 0).map((item) => ({ ...item, total: roundMoney(item.received * item.unitCost) })));
  const products = group(items, (item) => String(item.product)).map((list) => {
    const units = list.reduce((count, item) => count + item.received, 0);
    return { name: list.at(-1).name, units, average: roundMoney(sum(list, "total") / units), total: sum(list, "total") };
  });
  const isShort = (order) => order.items.some((item) => item.received < item.ordered);
  const units = items.reduce((count, item) => count + item.received, 0);
  const largest = (a, b) => b.total - a.total || a.name.localeCompare(b.name);
  return {
    stats: [
      stat("Bought", total, "money", "At what really arrived"),
      stat("Orders received", orders.length, "number"),
      stat("Units received", units, "number"),
      stat("Short deliveries", orders.filter(isShort).length, "number", "Fewer units than ordered"),
    ],
    notes: ["Only orders received on the Suppliers & orders page. Stock added by hand isn't included."],
    tables: [
      table("By supplier", [column("name", "Supplier"), column("orders", "Orders", "number"), column("total", "Amount", "money"), column("share", "Share", "percent")], suppliers.sort(largest), { orders: orders.length, total, share: total > 0 ? 100 : 0 }),
      table("By product", [column("name", "Product"), column("units", "Units", "number"), column("average", "Average cost", "money"), column("total", "Amount", "money")], products.sort(largest), { units, total }),
      table(
        "Every order",
        [column("date", "Received", "day"), column("order", "Order"), column("supplier", "Supplier"), column("items", "Items"), column("status", "Status"), column("total", "Amount", "money")],
        orders.map((order) => ({
          date: dayKey(order.closedAt),
          order: `PO-${order.number}`,
          supplier: order.supplierName,
          items: order.items.filter((item) => item.received > 0).map((item) => `${item.name} × ${item.received}`).join(", "),
          status: isShort(order) ? "Received, short" : "Received",
          total: order.total,
        })),
        { total },
      ),
    ],
  };
}

// `module` must be switched on for that report to be available.
const REPORTS = {
  sales: { build: salesReport },
  profit: { build: profitReport },
  expenses: { build: expenseReport, module: "expenses" },
  purchases: { build: purchaseReport, module: "suppliers" },
};

async function getReport(kind, query, now = new Date()) {
  const range = readRange(query, now);
  return { kind, from: range.from, to: range.to, madeAt: now, ...(await REPORTS[kind].build(range)) };
}

module.exports = { ReportError, REPORTS, getReport };
