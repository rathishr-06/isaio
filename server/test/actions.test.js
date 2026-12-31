// Uses its own database on the local MongoDB. Your real data is never touched.
const { testAsBusiness } = require("./helpers");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { Types } = mongoose;
const AuditEntry = require("../src/models/AuditEntry");
const Decision = require("../src/models/Decision");
const Expense = require("../src/models/Expense");
const Product = require("../src/models/Product");
const Sale = require("../src/models/Sale");
const StockMovement = require("../src/models/StockMovement");
const { getActionCenter, approve, reject, resolve, receive, cancel } = require("../src/services/actionService");
const { buildRecommendations, stillOpen } = require("../src/services/recommendationService");
const { dayKey } = require("../src/utils/shopTime");
const { runAsBusiness } = require("../src/utils/tenant");

const test = testAsBusiness();
const DAY_MS = 24 * 60 * 60 * 1000;
const later = (days) => new Date(Date.now() + days * DAY_MS);
const owner = { _id: new Types.ObjectId(), name: "Meena" };
const MODELS = [Product, Sale, StockMovement, Expense, Decision, AuditEntry];
let ghee;
let dal;
let bill;

const find = async (type, now) => (await getActionCenter(now)).recommendations.find((item) => item.type === type);
const steps = async (id) => (await AuditEntry.find({ decision: id }).sort({ createdAt: 1, _id: 1 })).map((entry) => entry.event);
const priceOf = async (product) => (await Product.findById(product._id)).price;
const stockOf = async (product) => (await Product.findById(product._id)).quantity;

test.before(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/isaii_test_actions?replicaSet=rs0", { serverSelectionTimeoutMS: 5000 });
  await Promise.all(MODELS.map((model) => model.init()));
});
test.beforeEach(async () => {
  for (const model of MODELS) await model.collection.deleteMany({});
  // On sale for 40 days, so the app knows how fast they sell
  const start = new Date(Date.now() - 40 * DAY_MS);
  [ghee, dal] = await Product.create([
    { name: "Ghee", category: "Dairy", price: 310, costPrice: 325, quantity: 400, createdAt: start },
    { name: "Dal", category: "Grocery", price: 165, costPrice: 100, quantity: 2, createdAt: start },
  ], { ordered: true });
  const line = (product) => ({ product: product._id, name: product.name, category: product.category, unitCost: product.costPrice, unitPrice: product.price, quantity: 2, subtotal: product.price * 2 });
  for (let i = 1; i <= 12; i++) {
    const items = [line(ghee), line(dal)];
    await Sale.create({ requestId: `actions-${i}`, items, units: 4, total: 950, soldAt: new Date(Date.now() - i * DAY_MS) });
  }
  const internet = { title: "Internet", category: "Other", amount: 999 };
  await Expense.create({ ...internet, date: dayKey(later(-4)) });
  bill = await Expense.create({ ...internet, date: dayKey(later(-3)) });
});
test.after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test("looking at recommendations changes nothing", async () => {
  const { recommendations, waiting, history } = await getActionCenter();
  assert.ok(["order", "belowCost", "duplicate"].every((type) => recommendations.some((item) => item.type === type)));
  assert.deepEqual([waiting, history], [[], []]);
  assert.equal(await Decision.countDocuments(), 0);
  assert.equal(await priceOf(ghee), 310);
  assert.ok(recommendations.every((item) => item.title && item.why && item.how && item.ignored && item.found));
  const ranks = recommendations.map((item) => ["critical", "high", "medium", "low"].indexOf(item.severity));
  assert.deepEqual(ranks, [...ranks].sort());
  assert.equal(new Set(recommendations.map((item) => item.key)).size, recommendations.length);
});

test("an approved price is changed, checked and recorded", async () => {
  const { key, action } = await find("belowCost");
  assert.equal(action.suggested, 342);
  const decision = await approve({ key, value: 345, from: 310 }, owner);
  assert.deepEqual([decision.status, decision.result], ["done", "Price of Ghee changed from ₹310 to ₹345"]);
  assert.equal(await priceOf(ghee), 345);
  assert.deepEqual(await steps(decision._id), ["approved", "executed", "verified"]);
  const { recommendations, history } = await getActionCenter();
  // The new price is given time before the app asks to change it again.
  assert.ok(!recommendations.some((item) => item.action?.kind === "setPrice" && item.action.name === "Ghee"));
  assert.deepEqual(history[0].steps.map((step) => step.by), ["Meena", "Meena", "App"]);
});

test("bad or outdated approvals change nothing", async () => {
  const { key } = await find("belowCost");
  for (const value of [undefined, "345", 0, -5, NaN, 310, 325, 200, 2e9]) await assert.rejects(approve({ key, value, from: 310 }, owner), { status: 400 }, String(value));
  await assert.rejects(approve({ key, value: 345, from: 300 }, owner), { status: 409 });
  for (const wrong of ["belowCost:made-up", "", null, { $ne: 1 }]) await assert.rejects(approve({ key: wrong, value: 345, from: 310 }, owner), { status: 409 });
  assert.equal(await priceOf(ghee), 310);
  assert.equal(await Decision.countDocuments(), 0);
});

test("an approved order adds stock only when it arrives, and only once", async () => {
  const { key, severity } = await find("order");
  assert.equal(severity, "high");
  const order = await approve({ key, value: 40 }, owner);
  assert.equal(order.status, "waiting");
  assert.equal(await stockOf(dal), 2);
  assert.equal(await find("order"), undefined);
  assert.equal((await getActionCenter()).waiting.length, 1);

  const arrivals = await Promise.allSettled([1, 2, 3].map(() => receive(String(order._id), 35, owner)));
  assert.equal(arrivals.filter((r) => r.status === "fulfilled" && r.value.status === "done").length, 1);
  assert.equal(await stockOf(dal), 37);
  assert.deepEqual(await steps(order._id), ["approved", "executed", "verified"]);
  assert.equal((await StockMovement.findOne({ decision: order._id })).change, 35);
});

test("approving twice at once makes one order, and a cancelled order can be suggested again", async () => {
  const { key } = await find("order");
  const results = await Promise.allSettled([1, 2, 3].map(() => approve({ key, value: 40 }, owner)));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const [{ id }] = (await getActionCenter()).waiting;
  await cancel(id, "Supplier has none", owner);
  await assert.rejects(receive(id, 40, owner), { status: 409 });
  await assert.rejects(cancel(id, "", owner), { status: 409 });
  assert.equal(await stockOf(dal), 2);
  assert.ok(await find("order"));
});

test("deleting a double entry removes that one and keeps its details", async () => {
  const { key } = await find("duplicate");
  const decision = await approve({ key }, owner);
  assert.equal(decision.status, "done");
  assert.equal(await Expense.countDocuments(), 1);
  assert.equal(await Expense.findById(bill._id), null);
  assert.match(decision.result, /^Deleted Internet, ₹999, Other, dated \d{4}-\d\d-\d\d$/);
});

test("an action that can't be carried out is recorded as failed", async () => {
  const { key } = await find("order");
  const order = await approve({ key, value: 40 }, owner);
  await Product.deleteOne({ _id: dal._id });
  await assert.rejects(receive(String(order._id), 40, owner), { status: 409 });
  assert.equal((await getActionCenter()).waiting.length, 1);
  assert.equal(await StockMovement.countDocuments(), 0);
});

test("a decision cut short by a restart is closed honestly", async () => {
  const base = { type: "belowCost", severity: "high", title: "T", why: "W" };
  const action = { kind: "setPrice", target: ghee._id, name: "Ghee", from: 300, value: 310 };
  const [never, unchecked] = await Decision.create([
    { ...base, key: "a", status: "approved", open: true, action: { ...action, from: 310, value: 345 } },
    { ...base, key: "b", status: "executed", action },
  ], { ordered: true });
  await getActionCenter(later(1));
  assert.equal((await Decision.findById(never._id)).status, "failed");
  assert.equal((await Decision.findById(unchecked._id)).status, "done");
  assert.equal(await priceOf(ghee), 310);
});

test("rejected and handled items rest, then return if still a problem", async () => {
  const { key } = await find("belowCost");
  await reject({ key, note: "Festival offer" }, owner);
  assert.equal(await find("belowCost"), undefined);
  assert.equal((await getActionCenter()).history[0].result, "Festival offer");
  const order = await find("order");
  await resolve({ key: order.key }, owner);
  assert.equal(await find("order"), undefined);
  assert.ok(await find("order", later(4)));
  assert.equal(await priceOf(ghee), 310);
});

test("a rejected item returns early once it is more serious", () => {
  const now = new Date();
  const item = { key: "order:1", severity: "critical" };
  const decision = { key: "order:1", severity: "high", hideUntil: later(2), covers: [] };
  assert.equal(stillOpen([item], [decision], now).length, 1);
  assert.equal(stillOpen([{ ...item, severity: "high" }], [decision], now).length, 0);
  assert.equal(stillOpen([item], [{ ...decision, hideUntil: null, open: true }], now).length, 0);
});

test("risks become recommendations only when they are real", () => {
  const risk = (id, level) => ({ id, level, detail: "Down 30%" });
  const build = (risks) => buildRecommendations({ ideas: [], risks, products: [], sales: { byProduct: [] } }).map((item) => [item.type, item.severity]);
  assert.deepEqual(build([risk("trend", "high"), risk("profit", "high"), risk("depend", "low"), risk("stock", "high"), risk("trend", "unknown")]), [["risk-profit", "critical"], ["risk-trend", "high"]]);
});

test("the history can't be changed, and other businesses see none of it", async () => {
  const { key } = await find("belowCost");
  const decision = await approve({ key, value: 345, from: 310 }, owner);
  const [entry] = await AuditEntry.find({ decision: decision._id });
  entry.detail = "Something else";
  await assert.rejects(entry.save(), /can't be changed/);
  await assert.rejects(AuditEntry.updateOne({ _id: entry._id }, { detail: "x" }), /can't be changed/);
  await assert.rejects(AuditEntry.deleteMany({}), /can't be changed/);
  const order = await approve({ key: (await find("order")).key, value: 5 }, owner);
  await runAsBusiness(new Types.ObjectId(), async () => {
    assert.deepEqual(await getActionCenter(), { recommendations: [], waiting: [], history: [] });
    await assert.rejects(receive(String(order._id), 5, owner), { status: 409 });
  });
});
