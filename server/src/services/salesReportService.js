const Sale = require("../models/Sale");
const { startOfDay, periodRange, recentDays, recentMonths, roundMoney } = require("../utils/shopTime");

// Reads sales and adds them up. MongoDB does the adding. Cancelled sales never count.

const TIMEZONE = "Asia/Kolkata";

// The sales a person recorded, or that were recorded for them
function ownSales(user) {
  const conditions = [{ recordedBy: user._id }];
  if (user.employee) conditions.push({ employee: user.employee });
  return { $or: conditions };
}

// Pass a user to list only that person's sales.
async function listSales(limit, user) {
  return Sale.find(user ? ownSales(user) : {})
    .sort({ soldAt: -1, _id: -1 })
    .limit(limit)
    .populate("customer", "name")
    .lean();
}

// ---- Totals for one period ----

async function addUpSales(filter) {
  const [totals] = await Sale.aggregate([
    { $match: filter },
    {
      $group: {
        _id: null,
        revenue: { $sum: "$total" },
        sales: { $sum: 1 },
        units: { $sum: "$units" },
      },
    },
  ]);
  return totals || { revenue: 0, sales: 0, units: 0 };
}

async function addUpProducts(filter) {
  const itemCost = { $multiply: [{ $ifNull: ["$items.unitCost", 0] }, "$items.quantity"] };
  const hasNoCost = { $eq: [{ $ifNull: ["$items.unitCost", null] }, null] };

  const rows = await Sale.aggregate([
    { $match: filter },
    { $sort: { soldAt: 1 } }, // oldest first, so $last below is the newest name
    { $unwind: "$items" }, // one row for each item sold
    {
      $group: {
        _id: "$items.product",
        name: { $last: "$items.name" },
        category: { $last: "$items.category" },
        units: { $sum: "$items.quantity" },
        orders: { $sum: 1 },
        revenue: { $sum: "$items.subtotal" },
        cost: { $sum: itemCost },
        withoutCost: { $sum: { $cond: [hasNoCost, 1, 0] } },
      },
    },
    { $sort: { revenue: -1, name: 1 } },
  ]);

  return rows.map((row) => ({
    productId: String(row._id),
    name: row.name,
    category: row.category,
    units: row.units,
    orders: row.orders,
    revenue: roundMoney(row.revenue),
    cost: roundMoney(row.cost),
    // null when any of these units was sold without a known cost
    profit: row.withoutCost > 0 ? null : roundMoney(row.revenue - row.cost),
  }));
}

// Totals for a period such as "today" or "month". Pass a user to count only that person's sales.
async function summarise(period, now, user) {
  const { label, from, to } = periodRange(period, now);

  const filter = { cancelledAt: null };
  if (user) Object.assign(filter, ownSales(user));
  if (from || to) filter.soldAt = {};
  if (from) filter.soldAt.$gte = from;
  if (to) filter.soldAt.$lt = to;

  const [totals, byProduct] = await Promise.all([addUpSales(filter), addUpProducts(filter)]);
  return {
    label,
    revenue: roundMoney(totals.revenue),
    sales: totals.sales,
    units: totals.units,
    byProduct,
  };
}

// ---- Figures for the charts ----

// Adds up revenue for each day ("%Y-%m-%d") or month ("%Y-%m").
// `keys` are the days or months to return. Those without sales are shown as zero.
async function revenueBy(format, keys, from) {
  const rows = await Sale.aggregate([
    { $match: { cancelledAt: null, soldAt: { $gte: from } } },
    {
      $group: {
        _id: { $dateToString: { date: "$soldAt", format, timezone: TIMEZONE } },
        revenue: { $sum: "$total" },
        sales: { $sum: 1 },
      },
    },
  ]);

  return keys.map((key) => {
    const row = rows.find((entry) => entry._id === key);
    if (!row) return { key, revenue: 0, sales: 0 };
    return { key, revenue: roundMoney(row.revenue), sales: row.sales };
  });
}

async function getSalesOverview(now = new Date()) {
  const days = recentDays(14, now);
  const months = recentMonths(6, now);

  const [today, month, daily, monthly] = await Promise.all([
    summarise("today", now),
    summarise("month", now),
    revenueBy("%Y-%m-%d", days, startOfDay(days[0])),
    revenueBy("%Y-%m", months, startOfDay(`${months[0]}-01`)),
  ]);

  return {
    today: { revenue: today.revenue, sales: today.sales, units: today.units },
    month: { revenue: month.revenue, sales: month.sales, units: month.units },
    topProducts: month.byProduct.slice(0, 5),
    daily,
    monthly,
  };
}

module.exports = { listSales, summarise, getSalesOverview };
