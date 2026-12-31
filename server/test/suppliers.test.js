// Uses its own database on the local MongoDB. Your real data is never touched.
const { testAsBusiness } = require("./helpers");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Expense = require("../src/models/Expense");
const Product = require("../src/models/Product");
const PurchaseOrder = require("../src/models/PurchaseOrder");
const StockMovement = require("../src/models/StockMovement");
const Supplier = require("../src/models/Supplier");
const Sale = require("../src/models/Sale");
const Decision = require("../src/models/Decision");
const service = require("../src/services/supplierService");
const { buildForecast, buildPlan } = require("../src/services/plannerService");
const { createProduct, deleteProduct } = require("../src/services/productService");
const { runAsBusiness } = require("../src/utils/tenant");

const test = testAsBusiness();
const MODELS = [Decision, Expense, Product, PurchaseOrder, Sale, StockMovement, Supplier];
const user = { name: "Arun" };
let nextId = 0;
let ravi;
let milk;
let soap;
const place = (items, extra) =>
  service.createOrder({ requestId: `order-test-${nextId++}`, supplierId: String(ravi._id), items: items.map(([p, quantity, unitCost]) => ({ productId: String(p._id), quantity, unitCost })), ...extra }, user);
const receive = (order, items, extra) =>
  service.receiveOrder(String(order._id), { items: items.map(([p, quantity, unitCost]) => ({ productId: String(p._id), quantity, unitCost })), ...extra }, user);
const read = (p) => Product.findById(p._id).lean();

test.before(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/isaii_test_suppliers?replicaSet=rs0", { serverSelectionTimeoutMS: 5000 });
  await Promise.all(MODELS.map((model) => model.init()));
});
test.beforeEach(async () => {
  await Promise.all(MODELS.map((model) => model.deleteMany({})));
  ravi = await service.createSupplier({ name: "Ravi Traders", phone: "+91 98765 43210" });
  milk = await createProduct({ name: "Milk", category: "Dairy", price: 30, costPrice: 26, quantity: 5 });
  soap = await createProduct({ name: "Soap", category: "Home", price: 40, costPrice: 30, quantity: 0 });
});
test.after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test("stock rises only when the order is received, by what really arrived", async () => {
  const order = await place([[milk, 50, 26], [soap, 20, 30]]);
  assert.deepEqual([order.number, order.total, order.status, order.supplierName], [1, 1900, "waiting", "Ravi Traders"]);
  assert.equal((await read(milk)).quantity, 5);

  const done = await receive(order, [[milk, 48, 27.5], [soap, 0, null]], { updateCosts: true, addExpense: true });
  assert.deepEqual([done.status, done.total, done.closedBy], ["received", 1320, "Arun"]);
  assert.deepEqual([(await read(milk)).quantity, (await read(milk)).costPrice], [53, 27.5]);
  assert.deepEqual([(await read(soap)).quantity, (await read(soap)).costPrice], [0, 30]);
  const [move] = await StockMovement.find({ purchaseOrder: order._id }).lean();
  assert.deepEqual([move.change, move.type, move.reason], [48, "add", "PO-1 from Ravi Traders"]);
  const [expense, ...others] = await Expense.find({}).lean();
  assert.deepEqual([expense.amount, expense.category, others.length], [1320, "Stock purchase", 0]);
  assert.ok(expense._id.equals(done.expense));
  const [row] = await service.listSuppliers();
  assert.deepEqual([row.phone, row.waiting, row.received, row.bought], ["9876543210", 0, 1, 1320]);
});

test("costs and expenses stay as they are unless asked", async () => {
  await receive(await place([[milk, 10, null]]), [[milk, 10, 99]]);
  assert.equal((await read(milk)).costPrice, 26);
  assert.equal(await Expense.countDocuments({}), 0);
});

test("an order is received once, even when clicked twice", async () => {
  const order = await place([[milk, 10, 26]]);
  const results = await Promise.allSettled([1, 2, 3].map(() => receive(order, [[milk, 10, 26]], { addExpense: true })));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal((await read(milk)).quantity, 15);
  assert.equal(await Expense.countDocuments({}), 1);
  await assert.rejects(service.cancelOrder(String(order._id), user), /already received/);
});

test("the same click never places two orders, and numbers never repeat", async () => {
  const same = { requestId: "same-request-1" };
  const [a, b] = await Promise.all([place([[milk, 1, 26]], same), place([[milk, 1, 26]], same)]);
  assert.ok(a._id.equals(b._id));
  const more = await Promise.all([1, 2, 3].map(() => place([[milk, 1, 26]])));
  assert.deepEqual(more.map((o) => o.number).sort(), [2, 3, 4]);
  const elsewhere = await runAsBusiness(new mongoose.Types.ObjectId(), async () => await service.getOrders());
  assert.equal(elsewhere.waiting.length, 0);
});

test("a failed receipt changes nothing", async () => {
  const order = await place([[milk, 10, 26], [soap, 10, 30]]);
  await deleteProduct(String(soap._id));
  await assert.rejects(receive(order, [[milk, 10, 26], [soap, 10, 30]], { addExpense: true }), /Soap was deleted/);
  assert.equal((await read(milk)).quantity, 5);
  assert.equal(await Expense.countDocuments({}), 0);
  assert.equal((await PurchaseOrder.findById(order._id)).status, "waiting");
  await assert.rejects(receive(order, [[milk, 10, 26]]), /has changed/);
  await assert.rejects(receive(order, [[milk, 0, 26], [soap, 0, 30]]), /cancel the order/);
  await assert.rejects(receive(order, [[milk, 10, null], [soap, 0, null]]), /each unit cost/);
  await receive(order, [[milk, 10, 26], [soap, 0, null]]);
  assert.equal((await read(milk)).quantity, 15);
});

test("bad orders are refused", async () => {
  for (const items of [[], [[milk, 0, 1]], [[milk, 1.5, 1]], [[milk, 1, -1]], [[milk, 1, 1], [milk, 2, 1]], [[{ _id: "x" }, 1, 1]]]) {
    await assert.rejects(place(items), service.SupplierError);
  }
  await assert.rejects(place([[milk, 1, 1]], { expectedOn: "2020-01-01" }), /later date/);
  const stranger = await runAsBusiness(new mongoose.Types.ObjectId(), async () => await service.createSupplier({ name: "Stranger" }));
  await assert.rejects(place([[milk, 1, 1]], { supplierId: String(stranger._id) }), /no longer in your list/);
  const service1 = await createProduct({ name: "Delivery", type: "service", category: "Service", price: 30 });
  await assert.rejects(place([[service1, 1, 1]]), /no longer exists/);
});

test("a supplier with an order on the way can't be deleted, and names don't repeat", async () => {
  await assert.rejects(service.createSupplier({ name: "ravi traders" }), /already in your list/);
  const order = await place([[milk, 10, 26]]);
  await assert.rejects(service.deleteSupplier(String(ravi._id)), /on the way/);
  assert.equal(await Supplier.countDocuments({}), 1);
  await service.cancelOrder(String(order._id), user);
  await service.deleteSupplier(String(ravi._id));
  assert.equal((await service.getOrders()).closed[0].supplierName, "Ravi Traders");
  assert.equal((await read(milk)).quantity, 5);
});

test("the planner doesn't suggest ordering what is already on its way", async () => {
  await place([[milk, 100, 26]]);
  await Decision.create({ key: "order:x", type: "order", severity: "high", title: "x", why: "x", status: "waiting", open: true, action: { kind: "addStock", target: milk._id, name: "Milk", value: 7 } });
  const onOrder = await service.loadOnOrder();
  assert.equal(onOrder.get(String(milk._id)), 107);
  const now = new Date();
  const product = { ...(await read(milk)), createdAt: new Date(now.getTime() - 60 * 864e5) };
  const sales = { byProduct: [{ productId: String(milk._id), units: 90, orders: 30 }] };
  const [without] = buildForecast([product], sales, 14, now).items;
  const forecast = buildForecast([{ ...product, onOrder: 107 }], sales, 14, now);
  assert.ok(without.order > 0);
  assert.deepEqual([forecast.items[0].order, forecast.items[0].onOrder, forecast.items[0].status], [0, 107, "soon"]);
  const none = { revenue: 0, byCategory: [], label: "last month" };
  const plan = buildPlan({ products: [product], forecast, sales, monthSales: none, previousSales: none, monthExpenses: none, previousExpenses: none, profit: { complete: true, netProfit: 1 } });
  assert.equal(plan.some((action) => action.id === "order"), false);
});
