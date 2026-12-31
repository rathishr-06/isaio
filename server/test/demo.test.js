// Runs in its own database. Your real data is never touched.
const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { TYPE_NAMES } = require("../src/config/businessTypes");
const { createAllDemos, createDemo, LOGINS } = require("../scripts/demoData");
const Business = require("../src/models/Business");
const Membership = require("../src/models/Membership");
const User = require("../src/models/User");
const { signIn } = require("../src/services/authService");
const { getIdeas } = require("../src/services/ideasService");
const { getPlanner } = require("../src/services/plannerService");
const { runAsBusiness } = require("../src/utils/tenant");

const COLLECTIONS = ["products", "sales", "stockmovements", "expenses", "employees", "decisions", "auditentries", "customers", "suppliers", "purchaseorders"];
const read = (name, business) => mongoose.connection.collection(name).find({ business }).toArray();

test.before(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/isaii_demo_test?replicaSet=rs0");
  await mongoose.connection.dropDatabase();
  for (const name of mongoose.modelNames()) await mongoose.model(name).init();
});
test.after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test("the demo needs a real owner first, and never touches their records", async () => {
  await assert.rejects(createDemo(), /Create your own owner account/);
  const mine = await Business.create({ name: "Real Gym", type: "Gym" });
  const me = await User.create({ name: "Real", login: "real@test.example", passwordHash: "x.y" });
  await Membership.create({ user: me._id, business: mine._id, role: "owner" });
  for (const name of COLLECTIONS) {
    await mongoose.connection.collection(name).insertOne({ business: mine._id, name: "Mine", requestId: "mine" });
  }
  const snapshot = async () =>
    JSON.stringify([await Business.findById(mine._id).lean(), await User.find({ _id: me._id }).lean(), await Membership.find({ business: mine._id }).lean(), ...(await Promise.all(COLLECTIONS.map((name) => read(name, mine._id))))]);
  const before = await snapshot();

  const first = await createDemo();
  const again = await createDemo();
  assert.equal(await snapshot(), before);
  assert.equal(String(again.business._id), String(first.business._id));
  assert.equal(await Business.countDocuments(), 2);
  assert.equal(await User.countDocuments(), 1 + LOGINS.length);
  assert.equal((await read("sales", first.business._id)).length, again.records.sales.length);

  const kept = await createDemo(new Date(), { keepLogins: true });
  assert.equal(kept.keptLogins, true);
  const staff = await Membership.findOne({ business: first.business._id, role: "staff" });
  assert.ok(kept.records.employees.some((employee) => employee._id.equals(staff.employee)));
  assert.ok(kept.records.sales.some((sale) => staff.user.equals(sale.recordedBy)));

  const { user } = await signIn({ login: LOGINS[0].login, password: again.accounts[0].password });
  const access = await Membership.find({ user: user._id });
  assert.deepEqual(access.map((m) => [String(m.business), m.role]), [[String(first.business._id), "owner"]]);
});

test("the demo records agree with each other", async () => {
  for (const now of [new Date("2026-12-30T17:00:00+05:30"), new Date("2027-03-01T07:00:00+05:30"), new Date("2026-08-31T23:00:00+05:30")]) {
    const { business } = await createDemo(now);
    const [products, sales, movements, expenses] = await Promise.all(COLLECTIONS.slice(0, 4).map((name) => read(name, business._id)));
    for (const product of products) {
      const history = movements.filter((m) => String(m.product) === String(product._id));
      assert.equal(history.reduce((sum, m) => sum + m.change, 0), product.quantity, product.name);
      assert.ok(history.every((m) => m.newQuantity >= 0 && m.previousQuantity + m.change === m.newQuantity));
    }
    for (const sale of sales) {
      assert.equal(sale.items.reduce((sum, i) => sum + i.subtotal, 0), sale.total);
      assert.ok(sale.soldAt <= now);
    }
    const today = new Date(now.getTime() + 5.5 * 3600000).toISOString().slice(0, 10);
    assert.ok(expenses.every((e) => e.date <= today));
  }
});

test("every planner feature has something to show", async () => {
  const { business } = await createDemo();
  const { plan, risks, briefing, forecast } = await runAsBusiness(business._id, () => getPlanner());
  assert.ok(plan.some((action) => action.id === "order") && plan.some((action) => action.id === "belowCost"));
  assert.ok(risks.some((risk) => risk.level === "high"));
  assert.ok(forecast.items.some((item) => item.order > 0));
  const types = new Set((await runAsBusiness(business._id, () => getIdeas())).map((idea) => idea.type));
  for (const type of ["order", "belowCost", "duplicate", "idle", "price", "quietDay", "pair", "promote"]) assert.ok(types.has(type), type);
  assert.ok(briefing.leaks >= 3 && briefing.yesterday.sales > 0);
});

test("one login opens a demo of every business type, and its records agree", async () => {
  const password = "test-demo-pass-1";
  await createAllDemos(new Date(), { password });
  const { accounts } = await createAllDemos(new Date(), { password });
  const demos = await Business.find({ demo: true });
  assert.deepEqual(demos.map((demo) => demo.type).sort(), [...TYPE_NAMES].sort());

  for (const account of accounts) {
    const access = await Membership.find({ user: account._id });
    assert.equal(access.length, TYPE_NAMES.length);
    assert.ok(access.every((membership) => membership.role === account.role));
    if (account.role === "customer") assert.ok(access.every((membership) => membership.customer));
  }

  for (const demo of demos) {
    const [products, sales, movements] = await Promise.all(COLLECTIONS.slice(0, 3).map((name) => read(name, demo._id)));
    assert.ok(sales.length > 100, demo.name);
    assert.ok(sales.every((sale) => sale.soldAt <= new Date()));
    for (const product of products.filter(({ type }) => type === "product")) {
      const history = movements.filter((movement) => movement.product.equals(product._id));
      assert.equal(history.reduce((sum, movement) => sum + movement.change, 0), product.quantity, product.name);
      assert.ok(history.every((movement) => movement.newQuantity >= 0));
    }
  }
});

test("a business that isn't the demo is never overwritten", async () => {
  await Business.updateMany({}, { demo: false });
  await assert.rejects(createDemo(), /isn't the demo/);
});
