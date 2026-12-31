// The figures behind each kind of dashboard, in a separate database.
const { testAsBusiness } = require("./helpers");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Employee = require("../src/models/Employee");
const Product = require("../src/models/Product");
const Sale = require("../src/models/Sale");
const { getDashboardFigures } = require("../src/services/dashboardService");
const { runAsBusiness } = require("../src/utils/tenant");

const test = testAsBusiness();
const MODELS = [Employee, Product, Sale];
const now = new Date("2026-06-20T18:00:00+05:30");
const shop = { type: "Retail shop" };
const DAY = 86400000;

test.before(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/isaii_test_dashboard?replicaSet=rs0", { serverSelectionTimeoutMS: 5000 });
  await Promise.all(MODELS.map((model) => model.init()));
});
test.beforeEach(() => Promise.all(MODELS.map((model) => model.deleteMany({}))));
test.after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

let nextId = 0;
const product = async (name, fields = {}) => {
  const saved = await Product.create({ name, category: "General", price: 100, costPrice: 60, quantity: 10, ...fields });
  await Product.collection.updateOne({ _id: saved._id }, { $set: { createdAt: new Date(now - 60 * DAY) } });
  return saved;
};
const sell = (soldAt, lines, extra = {}) => {
  const items = lines.map(([p, quantity]) => ({
    product: p._id, name: p.name, category: p.category, type: p.type, unitCost: p.costPrice, unitPrice: p.price, quantity, subtotal: p.price * quantity,
  }));
  return Sale.create({
    requestId: `dash-test-${nextId++}`, items, soldAt: new Date(soldAt),
    units: items.reduce((sum, i) => sum + i.quantity, 0), total: items.reduce((sum, i) => sum + i.subtotal, 0), ...extra,
  });
};

test("sales are split by Indian hour, category and type, without cancelled sales", async () => {
  const soap = await product("Soap");
  const visit = await product("Visit", { type: "service", category: "Fees", price: 500, costPrice: 0, quantity: 0 });
  await sell("2026-06-19T09:10:00+05:30", [[soap, 2]]);
  await sell("2026-06-20T09:50:00+05:30", [[soap, 1], [visit, 1]]);
  await sell("2026-06-20T12:00:00+05:30", [[visit, 1]]);
  await sell("2026-06-20T15:00:00+05:30", [[soap, 5]], { cancelledAt: now });
  await sell("2026-05-10T15:00:00+05:30", [[soap, 1]]); // more than 30 days ago

  const data = await getDashboardFigures(shop, now);
  assert.deepEqual(data.hours, [
    { hour: 9, revenue: 800, sales: 2 },
    { hour: 10, revenue: 0, sales: 0 },
    { hour: 11, revenue: 0, sales: 0 },
    { hour: 12, revenue: 500, sales: 1 },
  ]);
  assert.deepEqual(data.categories, [{ name: "Fees", revenue: 1000, units: 2 }, { name: "General", revenue: 300, units: 3 }]);
  assert.deepEqual([data.services.revenue, data.goods.revenue], [1000, 300]);
  assert.equal(data.averageBill, 433.33);
  assert.equal(data.unitsPerBill, 1.7);
  assert.equal(data.costPercent, 14); // 180 of 1300
  assert.deepEqual(data.change, { percent: 1200, against: "the first 20 days of last month" });
  assert.deepEqual(data.earners.map((e) => [e.name, e.profit]), [["Visit", 1000], ["Soap", 120]]);
});

test("a missing cost gives no cost share and no invented profit", async () => {
  await sell("2026-06-20T10:00:00+05:30", [[await product("Pen", { costPrice: null }), 1]]);
  const data = await getDashboardFigures(shop, now);
  assert.deepEqual([data.costPercent, data.earners], [null, []]);
});

test("stock without a sale in 30 days is valued at cost, and says when it isn't", async () => {
  await product("Old lamp", { quantity: 4 });
  await product("Old vase", { quantity: 1, costPrice: null });
  await product("Empty shelf", { quantity: 0 });
  await sell("2026-06-20T10:00:00+05:30", [[await product("Seller"), 1]]);
  const { idle } = await getDashboardFigures(shop, now);
  assert.deepEqual([idle.count, idle.total], [2, 340]);
  assert.deepEqual(idle.items.map((i) => [i.name, i.tiedUp, i.atCost]), [["Old lamp", 240, true], ["Old vase", 100, false]]);
});

test("staff figures are left out when Employees is switched off", async () => {
  const priya = await Employee.create({ name: "Priya", role: "Trainer" });
  await Employee.create({ name: "Ravi", role: "Trainer" });
  await sell("2026-06-20T10:00:00+05:30", [[await product("Soap"), 1]], { employee: priya._id, employeeName: "Priya" });
  assert.equal((await getDashboardFigures({ ...shop, moduleChoices: { employees: false } }, now)).staff, null);
});

test("a new business has no figures, and never sees another's", async () => {
  await sell("2026-06-20T10:00:00+05:30", [[await product("Soap"), 1]]);
  const empty = await runAsBusiness(new mongoose.Types.ObjectId(), async () => await getDashboardFigures(shop, now));
  assert.deepEqual([empty.averageBill, empty.unitsPerBill, empty.change, empty.costPercent], [null, null, null, null]);
  assert.deepEqual([empty.hours, empty.categories, empty.earners, empty.staff, empty.idle.items], [[], [], [], [], []]);
});
