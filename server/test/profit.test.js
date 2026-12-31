// Uses its own database on the local MongoDB. Your real data is never touched.
const { testAsBusiness } = require("./helpers");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Product = require("../src/models/Product");
const Sale = require("../src/models/Sale");
const StockMovement = require("../src/models/StockMovement");
const Expense = require("../src/models/Expense");
const { createProduct, setCostPrice } = require("../src/services/productService");
const { adjustStock } = require("../src/services/stockService");
const { createSale, cancelSale } = require("../src/services/salesService");
const { summarise } = require("../src/services/salesReportService");
const { summariseExpenses } = require("../src/services/expenseService");
const { getBusinessMetrics } = require("../src/services/metricsService");
const { buildProfit } = require("../src/services/profitService");

const test = testAsBusiness();
let nextId = 0;
const sell = (product, quantity) =>
  createSale({ requestId: `profit-test-${nextId++}`, items: [{ productId: String(product._id), quantity }] });
const spend = (category, amount) => Expense.create({ title: category, category, amount, date: "2026-01-01" });
const profit = async () => buildProfit(await summarise("all"), await summariseExpenses("all"));

test.before(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/isaii_test_profit?replicaSet=rs0", {
    serverSelectionTimeoutMS: 5000,
  });
  await Promise.all([Product, Sale, StockMovement, Expense].map((model) => model.init()));
});
test.beforeEach(() => Promise.all([Product, Sale, StockMovement, Expense].map((model) => model.deleteMany({}))));
test.after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test("profit subtracts item cost and expenses, but not stock purchases", async () => {
  const milk = await createProduct({ name: "Milk", category: "Dairy", price: 50, costPrice: 42.5, quantity: 20 });
  await sell(milk, 4);
  await spend("Rent", 10);
  await spend("Stock purchase", 5000);
  const result = await profit();
  assert.equal(result.costOfGoods, 170);
  assert.equal(result.grossProfit, 30);
  assert.equal(result.netProfit, 20);
  assert.equal(result.stockPurchases, 5000);
});

test("no profit is given while a cost is missing, and setting it completes earlier sales", async () => {
  const pen = await createProduct({ name: "Pen", category: "Stationery", price: 10, quantity: 20 });
  await sell(pen, 2);
  let result = await profit();
  assert.deepEqual([result.complete, result.netProfit, result.missingCost], [false, null, ["Pen"]]);

  await setCostPrice(pen._id, 6);
  result = await profit();
  assert.deepEqual([result.complete, result.netProfit], [true, 8]);
});

test("a cost change only affects later sales", async () => {
  const pen = await createProduct({ name: "Pen", category: "Stationery", price: 10, costPrice: 6, quantity: 20 });
  await sell(pen, 1);
  await setCostPrice(pen._id, 9);
  await sell(pen, 1);
  assert.equal((await profit()).grossProfit, 5); // 4 at the old cost, 1 at the new one
});

test("services sell without stock and count as profit", async () => {
  const membership = await createProduct({
    name: "Monthly membership",
    type: "service",
    category: "Membership",
    price: 1500,
    quantity: 99, // ignored
  });
  assert.equal(membership.quantity, 0);
  const sale = await sell(membership, 3);
  assert.equal(sale.total, 4500);
  assert.equal((await profit()).netProfit, 4500);
  assert.equal(await adjustStock(membership._id, "add", 5), null);

  const { totals, attention } = await getBusinessMetrics();
  assert.deepEqual([totals.services, totals.products, totals.out, attention.length], [1, 0, 0, 0]);

  await cancelSale(String(sale._id));
  assert.equal((await Product.findById(membership._id)).quantity, 0);
  assert.equal(await StockMovement.countDocuments(), 0);
  assert.equal((await profit()).revenue, 0);
});
