// Uses its own database on the local MongoDB. Your real data is never touched.
const { testAsBusiness } = require("./helpers");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { Types } = mongoose;
const Product = require("../src/models/Product");
const Sale = require("../src/models/Sale");
const StockMovement = require("../src/models/StockMovement");
const { createProduct, updateProduct, deleteProduct } = require("../src/services/productService");
const { createSale, cancelSale } = require("../src/services/salesService");
const { summarise } = require("../src/services/salesReportService");
const { runAsBusiness } = require("../src/utils/tenant");

const test = testAsBusiness();
let nextId = 0;
const sell = (...products) =>
  createSale({
    requestId: `product-test-${nextId++}`,
    items: products.map((product) => ({ productId: String(product._id), quantity: 2 })),
  });
const details = { name: "Milk 1 L", category: "Dairy", price: 32, costPrice: 27, lowStockThreshold: 5 };
let milk;
let pen;

test.before(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/isaii_test_products?replicaSet=rs0", { serverSelectionTimeoutMS: 5000 });
  await Promise.all([Product, Sale, StockMovement].map((model) => model.init()));
});
test.beforeEach(async () => {
  await Promise.all([Product, Sale, StockMovement].map((model) => model.deleteMany({})));
  milk = await createProduct({ name: "Milk", category: "Food", price: 30, costPrice: 25, quantity: 20 });
  pen = await createProduct({ name: "Pen", category: "Stationery", price: 10, quantity: 50 });
});
test.after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test("editing changes the details but never the stock or past sales", async () => {
  await sell(milk);
  const saved = await updateProduct(String(milk._id), { ...details, quantity: 999, type: "service" });
  assert.deepEqual([saved.name, saved.category, saved.price, saved.costPrice, saved.lowStockThreshold], ["Milk 1 L", "Dairy", 32, 27, 5]);
  assert.deepEqual([saved.quantity, saved.type], [18, "product"]);
  const [sold] = (await Sale.findOne()).items;
  assert.deepEqual([sold.name, sold.unitPrice, sold.unitCost], ["Milk", 30, 25]);
});

test("a cost left out stays unknown, and one entered later fills past sales", async () => {
  await sell(pen);
  const { costPrice, ...withoutCost } = details;
  assert.equal((await updateProduct(String(pen._id), withoutCost)).costPrice, null);
  assert.equal((await updateProduct(String(pen._id), details)).costPrice, costPrice);
  assert.equal((await Sale.findOne()).items[0].unitCost, costPrice);
});

test("bad details are refused and nothing is saved", async () => {
  for (const wrong of [{ name: " " }, { category: "" }, { price: -1 }, { price: "30" }, { price: NaN }, { costPrice: -5 }, { costPrice: null }, { lowStockThreshold: 1.5 }]) {
    await assert.rejects(updateProduct(String(milk._id), { ...details, ...wrong }), { status: 400 }, JSON.stringify(wrong));
  }
  assert.equal((await Product.findById(milk._id)).name, "Milk");
});

test("deleting keeps past totals and records the stock that left", async () => {
  await sell(milk);
  const before = await summarise("all");
  await deleteProduct(String(milk._id));
  assert.equal(await Product.findById(milk._id), null);
  assert.deepEqual(await summarise("all"), before);
  const last = await StockMovement.findOne({ reason: "Item deleted" });
  assert.deepEqual([last.change, last.newQuantity], [-18, 0]);
});

test("an item sold without a cost can't be deleted until the cost is set", async () => {
  await sell(pen);
  await assert.rejects(deleteProduct(String(pen._id)), { status: 409 });
  assert.ok(await Product.findById(pen._id));
  assert.equal(await StockMovement.countDocuments({ reason: "Item deleted" }), 0);
  await updateProduct(String(pen._id), details);
  await deleteProduct(String(pen._id));
  assert.equal(await Product.findById(pen._id), null);
});

test("a sale with a deleted item can still be cancelled", async () => {
  await updateProduct(String(pen._id), details);
  const sale = await sell(milk, pen);
  await deleteProduct(String(pen._id));
  await cancelSale(String(sale._id), "Wrong bill");
  assert.equal((await Product.findById(milk._id)).quantity, 20);
  assert.equal((await summarise("all")).revenue, 0);
});

test("another business can't edit or delete the item", async () => {
  await runAsBusiness(new Types.ObjectId(), async () => {
    await assert.rejects(async () => updateProduct(String(milk._id), details), { status: 404 });
    await assert.rejects(async () => deleteProduct(String(milk._id)), { status: 404 });
  });
  assert.equal((await Product.findById(milk._id)).name, "Milk");
  await assert.rejects(async () => deleteProduct("not-an-id"), { status: 404 });
});
