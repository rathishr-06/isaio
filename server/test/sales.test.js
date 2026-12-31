// Uses its own database on the local MongoDB. Your real data is never touched.
const { testAsBusiness } = require("./helpers");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Product = require("../src/models/Product");
const Sale = require("../src/models/Sale");
const StockMovement = require("../src/models/StockMovement");
const { adjustStock } = require("../src/services/stockService");
const { createProduct } = require("../src/services/productService");
const { createSale, cancelSale } = require("../src/services/salesService");
const { summarise, getSalesOverview } = require("../src/services/salesReportService");
const { periodRange } = require("../src/utils/shopTime");

const test = testAsBusiness();
let nextId = 0;
const sell = (...items) =>
  createSale({
    requestId: `test-request-${nextId++}`,
    items: items.map(([product, quantity]) => ({ productId: String(product._id), quantity })),
  });
const stock = async (product) => (await Product.findById(product._id)).quantity;
let milk;
let pen;

test.before(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/isaii_test_sales?replicaSet=rs0", {
    serverSelectionTimeoutMS: 5000,
  });
  await Promise.all([Product.init(), Sale.init(), StockMovement.init()]);
});
test.beforeEach(async () => {
  await Promise.all([Product.deleteMany({}), Sale.deleteMany({}), StockMovement.deleteMany({})]);
  [milk, pen] = await Product.create([
    { name: "Milk", category: "Dairy", price: 50, quantity: 10 },
    { name: "Pen", category: "Stationery", price: 10.1, quantity: 5 },
  ]);
});
test.after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test("a sale stores exact totals and reduces stock", async () => {
  const sale = await sell([milk, 2], [pen, 3]);
  assert.equal(sale.total, 130.3);
  assert.equal(sale.units, 5);
  assert.equal(await stock(milk), 8);
  assert.equal(await stock(pen), 2);
});

test("if one product is short, nothing changes", async () => {
  await assert.rejects(sell([milk, 2], [pen, 6]), /Only 5 of Pen left/);
  assert.equal(await stock(milk), 10);
  assert.equal(await stock(pen), 5);
  assert.equal(await Sale.countDocuments(), 0);
});

test("simultaneous sales never oversell", async () => {
  const results = await Promise.allSettled(Array.from({ length: 6 }, () => sell([milk, 3])));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 3);
  assert.equal(await stock(milk), 1);
});

test("the same request is only recorded once", async () => {
  const body = { requestId: "same-request-1", items: [{ productId: String(milk._id), quantity: 1 }] };
  await Promise.all([createSale(body), createSale(body)]);
  await createSale(body);
  assert.equal(await Sale.countDocuments(), 1);
  assert.equal(await stock(milk), 9);
});

test("cancelling returns stock, removes revenue and keeps the record", async () => {
  const sale = await sell([milk, 2], [pen, 3]);
  await sell([milk, 1]);
  await cancelSale(String(sale._id), "  Wrong product  ");
  assert.equal(await stock(milk), 9);
  assert.equal(await stock(pen), 5);

  const saved = await Sale.findById(sale._id);
  assert.ok(saved.cancelledAt);
  assert.equal(saved.cancelReason, "Wrong product");

  const today = await summarise("today");
  assert.deepEqual([today.revenue, today.sales, today.units], [50, 1, 1]);
  const overview = await getSalesOverview();
  assert.equal(overview.daily.at(-1).revenue, 50);
  assert.equal(overview.monthly.at(-1).revenue, 50);
});

test("a sale can only be cancelled once, even at the same moment", async () => {
  const sale = await sell([milk, 4]);
  const results = await Promise.allSettled([1, 2, 3].map(() => cancelSale(String(sale._id))));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(await stock(milk), 10);
  await assert.rejects(cancelSale(String(sale._id)), /already cancelled/);
  await assert.rejects(cancelSale(String(new mongoose.Types.ObjectId())), /not found/);
  await assert.rejects(cancelSale("nonsense"), /not found/);
});

test("every stock change is recorded", async () => {
  const soap = await createProduct({ name: "Soap", category: "Care", price: 30, quantity: 5 });
  await adjustStock(soap._id, "add", 10, "New delivery");
  await adjustStock(soap._id, "reduce", 2, "Damaged");
  const sale = await sell([soap, 3]);
  await cancelSale(String(sale._id), "Wrong bill");
  assert.equal(await adjustStock(soap._id, "reduce", 99), null);

  const history = await StockMovement.find({ product: soap._id }).sort({ createdAt: 1, _id: 1 }).lean();
  assert.deepEqual(
    history.map((m) => [m.type, m.previousQuantity, m.change, m.newQuantity, m.reason]),
    [
      ["opening", 0, 5, 5, ""],
      ["add", 5, 10, 15, "New delivery"],
      ["reduce", 15, -2, 13, "Damaged"],
      ["sale", 13, -3, 10, ""],
      ["cancel", 10, 3, 13, "Wrong bill"],
    ],
  );
  assert.equal(String(history[3].sale), String(sale._id));
});

test("a failed sale leaves no history", async () => {
  await assert.rejects(sell([milk, 2], [pen, 6]));
  assert.equal(await StockMovement.countDocuments(), 0);
});

test("invalid sales are rejected", async () => {
  await assert.rejects(sell(), /Add between/);
  for (const quantity of [0, -1, 1.5, "2"]) await assert.rejects(sell([milk, quantity]), /positive whole number/);
  await assert.rejects(sell([{ _id: new mongoose.Types.ObjectId() }, 1]), /no longer exists/);
});

test("days and months follow Indian time", async () => {
  // 1 January, 00:30 in India is still 31 December in UTC.
  const now = new Date("2027-01-01T00:30:00+05:30");
  const at = (soldAt, total) => ({
    requestId: `dated-${total}`,
    soldAt: new Date(soldAt),
    units: 1,
    total,
    items: [{ product: milk._id, name: "Milk", category: "Dairy", unitPrice: total, quantity: 1, subtotal: total }],
  });
  await Sale.create([
    at("2027-01-01T00:10:00+05:30", 7),
    at("2026-12-31T23:50:00+05:30", 20),
    at("2026-12-01T00:00:00+05:30", 300),
    at("2026-11-30T23:59:00+05:30", 4000),
  ]);
  const revenue = async (period) => (await summarise(period, now)).revenue;
  assert.equal(await revenue("today"), 7);
  assert.equal(await revenue("yesterday"), 20);
  assert.equal(await revenue("month"), 7);
  assert.equal(await revenue("lastMonth"), 320);
  assert.equal(await revenue("all"), 4327);

  const overview = await getSalesOverview(now);
  assert.deepEqual(overview.daily.slice(-2).map((d) => [d.key, d.revenue]), [["2026-12-31", 20], ["2027-01-01", 7]]);
  assert.deepEqual(overview.monthly.slice(-3).map((m) => [m.key, m.revenue]), [["2026-11", 4000], ["2026-12", 320], ["2027-01", 7]]);
  assert.equal(periodRange("lastMonth", now).from.toISOString(), "2026-11-30T18:30:00.000Z");
});
