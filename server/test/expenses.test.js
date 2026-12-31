// Uses its own database on the local MongoDB. Your real data is never touched.
const { testAsBusiness } = require("./helpers");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Expense = require("../src/models/Expense");
const service = require("../src/services/expenseService");

const test = testAsBusiness();
const rent = { title: "Shop rent", category: "Rent", amount: 15000, date: "2026-12-01", description: "" };

test.before(() =>
  mongoose.connect("mongodb://127.0.0.1:27017/isaii_test_expenses?replicaSet=rs0", { serverSelectionTimeoutMS: 5000 }),
);
test.beforeEach(() => Expense.deleteMany({}));
test.after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test("expenses can be added, edited, listed by month and deleted", async () => {
  const saved = await service.createExpense({ ...rent, title: "  Shop rent ", amount: 15000.456 });
  assert.equal(saved.title, "Shop rent");
  assert.equal(saved.amount, 15000.46);

  await service.updateExpense(String(saved._id), { ...rent, amount: 16000, date: "2026-11-30" });
  assert.equal((await service.listExpenses("2026-12")).length, 0);
  assert.equal((await service.listExpenses("2026-11"))[0].amount, 16000);

  await service.deleteExpense(String(saved._id));
  await assert.rejects(service.deleteExpense(String(saved._id)), /not found/);
  await assert.rejects(service.updateExpense("nonsense", rent), /not found/);
});

test("invalid expenses are rejected", async () => {
  const bad = [
    [{ title: " " }, /title/],
    [{ category: "Party" }, /category/],
    [{ amount: 0 }, /amount/],
    [{ amount: -5 }, /amount/],
    [{ amount: 0.001 }, /amount/],
    [{ amount: "100" }, /amount/],
    [{ amount: NaN }, /amount/],
    [{ date: "2026-02-30" }, /valid date/],
    [{ date: "2999-01-01" }, /future/],
  ];
  for (const [change, message] of bad) {
    await assert.rejects(async () => service.createExpense({ ...rent, ...change }), message);
  }
  assert.equal(await Expense.countDocuments(), 0);
  assert.throws(() => service.listExpenses("2026-13"), /valid month/);
});

test("summaries add up by day, month and category", async () => {
  const now = new Date("2026-12-30T00:30:00+05:30"); // still 29 December in UTC
  await Expense.create([
    rent,
    { ...rent, title: "EB bill", category: "Electricity", amount: 0.1, date: "2026-12-30" },
    { ...rent, title: "Wiring", category: "Electricity", amount: 0.2, date: "2026-12-30" },
    { ...rent, title: "Old rent", amount: 14000, date: "2026-11-30" },
  ]);
  const overview = await service.getExpenseOverview(now);
  assert.deepEqual(overview.today, { total: 0.3, count: 2 });
  assert.deepEqual(overview.month, { total: 15000.3, count: 3 });
  assert.deepEqual(overview.byCategory.map((c) => [c.category, c.total]), [["Rent", 15000], ["Electricity", 0.3]]);
  assert.deepEqual(overview.daily.at(-1), { key: "2026-12-30", total: 0.3, count: 2 });
  assert.deepEqual(overview.monthly.slice(-2).map((m) => m.total), [14000, 15000.3]);

  assert.equal((await service.summariseExpenses("lastMonth", undefined, now)).total, 14000);
  assert.equal((await service.summariseExpenses("month", "Rent", now)).total, 15000);
  assert.equal((await service.summariseExpenses("all", undefined, now)).total, 29000.3);
});
