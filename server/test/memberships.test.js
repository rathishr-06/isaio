// Uses its own database on the local MongoDB. Your real data is never touched.
const { testAsBusiness } = require("./helpers");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Customer = require("../src/models/Customer");
const Product = require("../src/models/Product");
const Sale = require("../src/models/Sale");
const StockMovement = require("../src/models/StockMovement");
const Subscription = require("../src/models/Subscription");
const { createCustomer, deleteCustomer } = require("../src/services/customerService");
const { createProduct } = require("../src/services/productService");
const plans = require("../src/services/planService");
const { createSale, cancelSale } = require("../src/services/salesService");
const { summarise } = require("../src/services/salesReportService");
const { listMembers, summariseMembers } = require("../src/services/subscriptionService");
const { addDays, dayKey, planEnd } = require("../src/utils/shopTime");
const { runAsBusiness } = require("../src/utils/tenant");

const test = testAsBusiness();
const MODELS = [Customer, Product, Sale, StockMovement, Subscription];
const today = () => dayKey(new Date());
const month = { count: 1, unit: "month" };
let nextId = 0;
const newId = () => `member-test-${nextId++}`;
const plan = (over = {}) => plans.createPlan({ name: "Monthly", category: "Membership", price: 1500, duration: month, ...over });
const enroll = (person, item, over = {}) => plans.enroll({ requestId: newId(), customerId: String(person._id), planId: String(item._id), ...over });
const days = (row) => [row.startsOn, row.endsOn];

test.before(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/isaii_test_memberships?replicaSet=rs0", { serverSelectionTimeoutMS: 5000 });
  await Promise.all(MODELS.map((model) => model.init()));
});
test.beforeEach(() => Promise.all(MODELS.map((model) => model.deleteMany({}))));
test.after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test("a plan's last day is right for every length of month", () => {
  const ends = (start, count, unit = "month") => planEnd(start, { count, unit });
  assert.equal(ends("2026-01-15", 1), "2026-02-14");
  assert.equal(ends("2026-01-01", 1), "2026-01-31");
  assert.equal(ends("2026-01-31", 1), "2026-02-28");
  assert.equal(ends("2028-01-31", 1), "2028-02-29");
  assert.equal(ends("2026-03-31", 1), "2026-04-30");
  assert.equal(ends("2026-12-30", 3), "2027-03-29");
  assert.equal(ends("2026-04-01", 12), "2027-03-31");
  assert.equal(ends("2026-12-30", 1, "day"), "2026-12-30");
  assert.equal(ends("2026-12-30", 10, "day"), "2027-01-08");
});

test("the fee and the dates are saved together, and a second click adds nothing", async () => {
  const [arun, monthly] = [await createCustomer({ name: "Arun" }), await plan()];
  const requestId = newId();
  const [first, again] = await Promise.all([enroll(arun, monthly, { requestId }), enroll(arun, monthly, { requestId })]);
  assert.equal(String(first._id), String(again._id));
  assert.deepEqual(days(first), [today(), planEnd(today(), month)]);
  assert.deepEqual([await Subscription.countDocuments(), await Sale.countDocuments()], [1, 1]);
  assert.equal((await summarise("month")).revenue, 1500);
  const sale = await Sale.findOne().lean();
  assert.deepEqual([String(sale.customer), days(sale.items[0])], [String(arun._id), days(first)]);
});

test("a renewal follows the present plan, and another kind of plan runs alongside", async () => {
  const [arun, monthly] = [await createCustomer({ name: "Arun" }), await plan()];
  const quarterly = await plan({ name: "Quarterly", price: 4000, duration: { count: 3, unit: "month" } });
  const trainer = await plan({ name: "Personal training", category: "Training", duration: { count: 10, unit: "day" } });
  const first = await enroll(arun, monthly);
  // Two at the same moment still follow each other
  const more = await Promise.all([enroll(arun, quarterly), enroll(arun, monthly)]);
  const [second, third] = more.sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  assert.equal(second.startsOn, addDays(first.endsOn, 1));
  assert.equal(third.startsOn, addDays(second.endsOn, 1));
  assert.equal((await enroll(arun, trainer)).startsOn, today());
  const rows = await listMembers();
  assert.deepEqual(rows.map((r) => [r.category, r.planName, r.until, r.status]).sort(), [
    ["Membership", "Monthly", third.endsOn, "active"],
    ["Training", "Personal training", addDays(today(), 9), "active"],
  ]);
  assert.deepEqual([(await summariseMembers()).active, (await summariseMembers()).total], [1, 1]);
});

test("the list shows who is ending, ended and yet to start", async () => {
  const pass = await plan({ name: "Pass", duration: { count: 10, unit: "day" } });
  const starts = { Ending: -3, LastDay: -9, Ended: -10, LongAgo: -60, Later: 5, Fresh: 0 };
  for (const [name, offset] of Object.entries(starts)) {
    await enroll(await createCustomer({ name }), pass, { alreadyPaid: true, startsOn: addDays(today(), offset) });
  }
  assert.deepEqual((await listMembers()).map((r) => [r.name, r.status, r.daysLeft]), [
    ["LastDay", "ending", 0],
    ["Ending", "ending", 6],
    ["Ended", "expired", -1],
    ["LongAgo", "expired", -51],
    ["Fresh", "active", 9],
    ["Later", "upcoming", 14],
  ]);
  const summary = await summariseMembers();
  assert.deepEqual([summary.total, summary.active, summary.ending.length, summary.expired.length], [6, 3, 2, 2]);
  assert.equal(await Sale.countDocuments(), 0); // paid earlier, so no revenue is invented

  const ended = await Customer.findOne({ name: "Ended" });
  assert.equal((await enroll(ended, pass)).startsOn, today()); // a late renewal starts today
  assert.equal((await listMembers()).find((r) => r.name === "Ended").startsOn, today());
});

test("cancelling the sale ends the plan, and one with a payment can't be cancelled alone", async () => {
  const [arun, monthly] = [await createCustomer({ name: "Arun" }), await plan()];
  const paid = await enroll(arun, monthly);
  await assert.rejects(plans.cancelSubscription(String(paid._id)), /Cancel the sale/);
  await cancelSale(String(paid.sale), "Wrong plan");
  assert.deepEqual(await listMembers(), []);
  assert.equal((await enroll(arun, monthly)).startsOn, today()); // the cancelled one is not followed

  const requestId = newId();
  const old = { alreadyPaid: true, startsOn: addDays(today(), -5), requestId };
  const [a, b] = await Promise.all([enroll(arun, monthly, old), enroll(arun, monthly, old)]);
  assert.equal(String(a._id), String(b._id));
  await plans.cancelSubscription(String(a._id));
  await assert.rejects(plans.cancelSubscription(String(a._id)), /already cancelled/);
  assert.equal((await plans.getHistory(String(arun._id))).length, 3);
});

test("a plan sold on the sales page starts too, only where plans are in use", async () => {
  const [arun, monthly] = [await createCustomer({ name: "Arun" }), await plan()];
  const sell = (over, options) => createSale({ requestId: newId(), items: [{ productId: String(monthly._id), quantity: 1 }], customerId: String(arun._id), ...over }, undefined, options);
  await assert.rejects(sell({ customerId: null }, { plans: true }), /Choose who Monthly is for/);
  await assert.rejects(sell({ items: [{ productId: String(monthly._id), quantity: 2 }] }, { plans: true }), /one Monthly at a time/);
  assert.equal(await Sale.countDocuments(), 0);
  await sell({}, { plans: true });
  assert.equal((await listMembers()).length, 1);
  await sell({ customerId: null, items: [{ productId: String(monthly._id), quantity: 2 }] });
  assert.equal(await Subscription.countDocuments(), 1);
});

test("plans are checked, and changing one leaves people's dates alone", async () => {
  for (const duration of [undefined, { count: 0, unit: "month" }, { count: 1.5, unit: "month" }, { count: 61, unit: "month" }, { count: 1, unit: "toString" }]) {
    await assert.rejects(plan({ duration }), plans.PlanError);
  }
  await assert.rejects(plan({ price: -1 }), /price/);
  const arun = await createCustomer({ name: "Arun" });
  const service = await createProduct({ name: "Gym fee", type: "service", category: "Membership", price: 900 });
  assert.deepEqual((await plans.getOverview()).services.map((s) => s.name), ["Gym fee"]);
  await assert.rejects(enroll(arun, service), /no longer exists/);
  const details = { name: "Gym fee", category: "Membership", price: 1000 };
  const turned = await plans.updatePlan(String(service._id), { ...details, duration: month });
  const sold = await enroll(arun, turned);
  await plans.updatePlan(String(service._id), { ...details, price: 2000, duration: { count: 2, unit: "month" } });
  assert.equal((await Subscription.findById(sold._id)).endsOn, sold.endsOn);
  assert.equal((await summarise("month")).revenue, 1000);
  const goods = await createProduct({ name: "Protein bar", category: "Food", price: 50, quantity: 5 });
  await assert.rejects(plans.updatePlan(String(goods._id), { ...details, duration: month }), /no longer exists/);
  for (const startsOn of ["tomorrow", "2026-02-30", addDays(today(), 400), { $gt: "" }]) {
    await assert.rejects(enroll(arun, turned, { startsOn }), /start date/);
  }
  await assert.rejects(enroll(arun, turned, { alreadyPaid: true }), /day this plan started/);
});

test("another business's members and plans can't be used, and a deleted member leaves the list", async () => {
  const [arun, monthly] = [await createCustomer({ name: "Arun" }), await plan()];
  const other = new mongoose.Types.ObjectId();
  const sold = await enroll(arun, monthly);
  await runAsBusiness(other, async () => {
    assert.deepEqual(await listMembers(), []);
    await assert.rejects(enroll(arun, monthly), /no longer exists/);
    await assert.rejects(enroll(arun, await plan(), { alreadyPaid: true, startsOn: today() }), /no longer in your list/);
    await assert.rejects(plans.cancelSubscription(String(sold._id)), /not found/);
    await assert.rejects(plans.getHistory(String(arun._id)), /no longer/);
  });
  await deleteCustomer(String(arun._id));
  assert.deepEqual(await listMembers(), []);
  assert.equal((await Subscription.findById(sold._id)).customer, null);
  assert.equal((await summarise("month")).revenue, 1500);
});
