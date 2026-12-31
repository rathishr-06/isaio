// Uses its own database on the local MongoDB. Your real data is never touched.
const { testAsBusiness } = require("./helpers");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Expense = require("../src/models/Expense");
const PurchaseOrder = require("../src/models/PurchaseOrder");
const Sale = require("../src/models/Sale");
const { getReport } = require("../src/services/reportService");
const { runAsBusiness } = require("../src/utils/tenant");

const test = testAsBusiness();
const MODELS = [Expense, PurchaseOrder, Sale];
const now = new Date("2026-08-20T12:00:00+05:30");
const august = { from: "2026-08-01", to: "2026-08-20" };
const ids = { milk: new mongoose.Types.ObjectId(), cut: new mongoose.Types.ObjectId(), ravi: new mongoose.Types.ObjectId(), priya: new mongoose.Types.ObjectId() };
let nextId = 0;
function sell(at, lines, extra) {
  const items = lines.map(([name, quantity, unitPrice, unitCost]) => ({ product: ids[name], name, category: name === "cut" ? "Service" : "Dairy", type: "product", quantity, unitPrice, unitCost, subtotal: quantity * unitPrice }));
  return Sale.create({ requestId: `report-${nextId++}-test`, items, units: items.reduce((s, i) => s + i.quantity, 0), total: items.reduce((s, i) => s + i.subtotal, 0), soldAt: new Date(at), ...extra });
}
const spend = (date, category, amount) => Expense.create({ title: `${category} bill`, category, amount, date });
const byTitle = (report, title) => report.tables.find((t) => t.title === title);
const stats = (report) => Object.fromEntries(report.stats.map((s) => [s.label, s.value]));

test.before(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/isaii_test_reports?replicaSet=rs0", { serverSelectionTimeoutMS: 5000 });
  await Promise.all(MODELS.map((model) => model.init()));
});
test.beforeEach(() => Promise.all(MODELS.map((model) => model.deleteMany({}))));
test.after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test("sales count on the Indian calendar day, and both end days are included", async () => {
  await sell("2026-07-31T23:59:59+05:30", [["milk", 9, 30, 25]]);
  await sell("2026-08-01T00:00:00+05:30", [["milk", 1, 30, 25]], { employee: ids.priya, employeeName: "Priya" });
  await sell("2026-08-20T23:59:59+05:30", [["milk", 2, 30, 25], ["cut", 1, 100, 0]]);
  await sell("2026-08-21T00:00:00+05:30", [["milk", 9, 30, 25]]);
  await sell("2026-08-05T10:00:00+05:30", [["milk", 5, 30, 25]], { cancelledAt: now });
  const report = await getReport("sales", august, now);
  assert.deepEqual(stats(report), { Revenue: 190, Sales: 2, "Units sold": 4, "Average sale": 95 });
  assert.match(report.notes[0], /1 cancelled sale worth ₹150/);
  const days = byTitle(report, "By day");
  assert.equal(days.rows.length, 20);
  assert.deepEqual([days.rows[0].revenue, days.rows[1].revenue, days.rows[19].revenue], [30, 0, 160]);
  for (const table of report.tables) assert.equal(table.rows.reduce((s, r) => s + r.revenue, 0), 190, table.title);
  assert.deepEqual(byTitle(report, "By staff").rows.map((r) => [r.name, r.revenue]), [["No staff name", 160], ["Priya", 30]]);
});

test("the profit report adds up, and leaves stock purchases out", async () => {
  await sell("2026-08-02T10:00:00+05:30", [["milk", 10, 30, 25]]);
  await sell("2026-08-03T10:00:00+05:30", [["cut", 2, 100, 0]]);
  await spend("2026-08-03", "Rent", 90);
  await spend("2026-08-04", "Stock purchase", 5000);
  const report = await getReport("profit", august, now);
  assert.deepEqual(stats(report), { Revenue: 500, "Gross profit": 250, Expenses: 90, "Net profit": 160 });
  const days = byTitle(report, "By day");
  assert.equal(days.rows.reduce((s, r) => s + r.net, 0), 160);
  assert.deepEqual(days.rows[2], { when: "2026-08-03", revenue: 200, cost: 0, expenses: 90, net: 110 });
  assert.match(report.notes[0], /5,000 of stock purchases is left out/);
});

test("no profit is claimed when a cost is missing, but other days still show it", async () => {
  await sell("2026-08-02T10:00:00+05:30", [["milk", 10, 30, 25]]);
  await sell("2026-08-03T10:00:00+05:30", [["cut", 1, 100, null]]);
  const report = await getReport("profit", august, now);
  assert.deepEqual([stats(report)["Net profit"], stats(report)["Gross profit"]], [null, null]);
  const days = byTitle(report, "By day");
  assert.deepEqual([days.rows[1].net, days.rows[2].net, days.total.net], [50, null, null]);
  assert.match(report.notes[0], /cost price is set for cut/);
  await sell("2026-08-04T10:00:00+05:30", [["milk", 1, 30, 25]]);
  await spend("2026-08-05", "Rent", 1000);
  await Sale.deleteMany({ "items.name": "cut" });
  assert.equal(stats(await getReport("profit", august, now))["Net loss"], 945);
});

test("expenses and purchases list every record in the period", async () => {
  await spend("2026-07-31", "Rent", 1);
  await spend("2026-08-01", "Rent", 100.1);
  await spend("2026-08-20", "Transport", 50.2);
  const expenses = await getReport("expenses", august, now);
  assert.equal(stats(expenses)["Total spent"], 150.3);
  assert.deepEqual(byTitle(expenses, "Every expense").rows.map((r) => r.amount), [100.1, 50.2]);

  const order = (number, status, closedAt, received, unitCost) =>
    PurchaseOrder.create({ number, requestId: `report-order-${number}`, supplier: ids.ravi, supplierName: "Ravi", status, closedAt, total: received * unitCost, items: [{ product: ids.milk, name: "Milk", ordered: 10, received, unitCost }] });
  await order(1, "received", new Date("2026-08-10T10:00:00+05:30"), 10, 20);
  await order(2, "received", new Date("2026-08-11T10:00:00+05:30"), 5, 26);
  await order(3, "cancelled", new Date("2026-08-11T10:00:00+05:30"), 0, 26);
  await order(4, "waiting", null, 0, 26);
  const purchases = await getReport("purchases", august, now);
  assert.deepEqual(stats(purchases), { Bought: 330, "Orders received": 2, "Units received": 15, "Short deliveries": 1 });
  assert.deepEqual(byTitle(purchases, "By product").rows, [{ name: "Milk", units: 15, average: 22, total: 330 }]);
  assert.deepEqual(byTitle(purchases, "Every order").rows.map((r) => [r.order, r.date, r.status]), [["PO-1", "2026-08-10", "Received"], ["PO-2", "2026-08-11", "Received, short"]]);
});

test("long periods go month by month, and empty ones don't fail", async () => {
  await sell("2026-02-28T10:00:00+05:30", [["milk", 1, 30, 25]]);
  const report = await getReport("sales", { from: "2025-04-01", to: "2026-03-31" }, now);
  const months = byTitle(report, "By month");
  assert.deepEqual([months.rows.length, months.rows[0].when, months.rows[10].revenue], [12, "2025-04", 30]);
  await Sale.deleteMany({});
  for (const kind of ["sales", "profit", "expenses", "purchases"]) assert.equal((await getReport(kind, august, now)).stats.length, 4);
  await sell("2026-08-02T10:00:00+05:30", [["milk", 1, 30, 25]]);
  const other = await runAsBusiness(new mongoose.Types.ObjectId(), async () => await getReport("sales", august, now));
  assert.equal(stats(other).Revenue, 0);
});

test("bad dates are refused", async () => {
  for (const query of [{}, { from: "2026-08-01" }, { from: "2026-02-30", to: "2026-08-01" }, { from: "2026-08-10", to: "2026-08-01" }, { from: "2026-08-01", to: "2026-08-21" }, { from: "2020-01-01", to: "2026-08-01" }, { from: ["2026-08-01"], to: { $gt: "" } }]) {
    await assert.rejects(getReport("sales", query, now), { status: 400 });
  }
});
