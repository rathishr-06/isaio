const mongoose = require("mongoose");
const Expense = require("../models/Expense");
const { dayKey, isRealDate, periodRange, recentDays, recentMonths, roundMoney } = require("../utils/shopTime");

const { EXPENSE_CATEGORIES } = Expense;
const MAX_AMOUNT = 1_000_000_000;

class ExpenseError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function validateExpense(body) {
  const text = (value) => (typeof value === "string" ? value.trim() : "");
  const { amount, category, date } = body || {};
  const title = text(body?.title);
  const description = text(body?.description);

  if (!title || title.length > 100) throw new ExpenseError(400, "Enter a title of up to 100 characters");
  if (!EXPENSE_CATEGORIES.includes(category)) throw new ExpenseError(400, "Choose a category");
  if (typeof amount !== "number" || !(roundMoney(amount) > 0) || amount > MAX_AMOUNT) {
    throw new ExpenseError(400, "Enter an amount greater than zero");
  }
  if (typeof date !== "string" || !isRealDate(date)) {
    throw new ExpenseError(400, "Enter a valid date");
  }
  if (date > dayKey(new Date())) throw new ExpenseError(400, "The date can't be in the future");
  if (description.length > 500) throw new ExpenseError(400, "Keep the description under 500 characters");

  return { title, category, amount: roundMoney(amount), date, description };
}

const createExpense = (body) => Expense.create(validateExpense(body));

async function updateExpense(id, body) {
  const fields = validateExpense(body);
  const expense = mongoose.isObjectIdOrHexString(id)
    ? await Expense.findByIdAndUpdate(id, fields, { returnDocument: "after", runValidators: true })
    : null;
  if (!expense) throw new ExpenseError(404, "Expense not found");
  return expense;
}

async function deleteExpense(id) {
  const expense = mongoose.isObjectIdOrHexString(id) ? await Expense.findByIdAndDelete(id) : null;
  if (!expense) throw new ExpenseError(404, "Expense not found");
  return expense;
}

function listExpenses(month) {
  if (typeof month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new ExpenseError(400, "Choose a valid month");
  }
  return Expense.find({ date: { $gte: `${month}-01`, $lte: `${month}-31` } })
    .sort({ date: -1, _id: -1 })
    .lean();
}

// Totals for a period, optionally for one category.
async function summariseExpenses(period, category, now = new Date()) {
  const { label, from, to } = periodRange(period, now);
  const date = { ...(from && { $gte: dayKey(from) }), ...(to && { $lt: dayKey(to) }) };
  const match = { ...((from || to) && { date }), ...(category && { category }) };

  const [byCategory, largest] = await Promise.all([
    Expense.aggregate([
      { $match: match },
      { $group: { _id: "$category", total: { $sum: "$amount" }, count: { $sum: 1 } } },
      { $sort: { total: -1, _id: 1 } },
    ]),
    Expense.find(match).sort({ amount: -1, date: -1 }).limit(5).select("title category amount date").lean(),
  ]);

  return {
    label,
    total: roundMoney(byCategory.reduce((sum, row) => sum + row.total, 0)),
    count: byCategory.reduce((sum, row) => sum + row.count, 0),
    byCategory: byCategory.map((row) => ({ category: row._id, total: roundMoney(row.total), count: row.count })),
    largest,
  };
}

async function totalsBy(keyLength, keys) {
  const rows = await Expense.aggregate([
    { $match: { date: { $gte: keys[0] } } },
    { $group: { _id: { $substrBytes: ["$date", 0, keyLength] }, total: { $sum: "$amount" }, count: { $sum: 1 } } },
  ]);
  const found = new Map(rows.map((row) => [row._id, row]));
  return keys.map((key) => ({
    key,
    total: roundMoney(found.get(key)?.total || 0),
    count: found.get(key)?.count || 0,
  }));
}

async function getExpenseOverview(now = new Date()) {
  const [today, month, daily, monthly] = await Promise.all([
    summariseExpenses("today", undefined, now),
    summariseExpenses("month", undefined, now),
    totalsBy(10, recentDays(14, now)),
    totalsBy(7, recentMonths(6, now)),
  ]);
  return {
    todayKey: dayKey(now),
    today: { total: today.total, count: today.count },
    month: { total: month.total, count: month.count },
    byCategory: month.byCategory,
    daily,
    monthly,
  };
}

module.exports = {
  ExpenseError,
  createExpense,
  updateExpense,
  deleteExpense,
  listExpenses,
  summariseExpenses,
  getExpenseOverview,
};
