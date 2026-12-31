// Uses its own database on the local MongoDB. Your real data is never touched.
const { testAsBusiness } = require("./helpers");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const DiningTable = require("../src/models/DiningTable");
const Employee = require("../src/models/Employee");
const Product = require("../src/models/Product");
const Sale = require("../src/models/Sale");
const StockMovement = require("../src/models/StockMovement");
const TableOrder = require("../src/models/TableOrder");
const service = require("../src/services/orderService");
const { createProduct, deleteProduct } = require("../src/services/productService");
const { asksAboutTables } = require("../src/services/questionService");
const { cancelSale, createSale } = require("../src/services/salesService");
const { summarise } = require("../src/services/salesReportService");
const { runAsBusiness } = require("../src/utils/tenant");

const test = testAsBusiness();
const MODELS = [DiningTable, Employee, Product, Sale, StockMovement, TableOrder];
const PLACE = { type: "Restaurant" };
const MANAGER = { role: "manager", name: "Mani" };
const STAFF = { role: "staff", name: "Sam" };
let nextId = 0;
const newId = () => `order-test-${nextId++}`;
const dosa = () => createProduct({ name: "Dosa", type: "service", category: "Breakfast", price: 60, costPrice: 20 });
const cola = (quantity = 5) => createProduct({ name: "Cola", category: "Drinks", price: 40.5, costPrice: 30, quantity });
const tables = async (...names) => (await service.addTables({ names })).map((table) => String(table._id));
const open = async (tableId) => String((await service.openOrder({ requestId: newId(), tableId }, STAFF))._id);
const put = (order, product, change = 1, user = STAFF) => service.changeItem(order, { productId: String(product._id), change }, user);
const bill = (order, total, over = {}) => service.billOrder(order, { total, ...over }, MANAGER, PLACE);
const view = () => service.getOverview(PLACE, MANAGER);

test.before(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/isaii_test_orders?replicaSet=rs0", { serverSelectionTimeoutMS: 5000 });
  await Promise.all(MODELS.map((model) => model.init()));
});
test.beforeEach(() => Promise.all(MODELS.map((model) => model.deleteMany({}))));
test.after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test("a table order becomes one bill, and stock goes down then", async () => {
  const [[one], food, drink] = [await tables("Table 1"), await dosa(), await cola()];
  const order = await open(one);
  await put(order, food, 2);
  await put(order, drink);
  await put(order, food);
  let [shown] = (await view()).orders;
  assert.deepEqual([shown.place, shown.total, shown.units, shown.items.map((i) => [i.name, i.quantity, i.subtotal])], ["Table 1", 220.5, 4, [["Dosa", 3, 180], ["Cola", 1, 40.5]]]);
  assert.equal((await Product.findById(drink._id)).quantity, 5);

  const results = await Promise.all([bill(order, 220.5), bill(order, 220.5)]);
  assert.deepEqual(results.map((r) => r.total), [220.5, 220.5]);
  assert.deepEqual([await Sale.countDocuments(), (await Product.findById(drink._id)).quantity, (await summarise("month")).revenue], [1, 4, 220.5]);
  const after = await view();
  assert.deepEqual([after.orders.length, after.closed[0].status, after.closed[0].total], [0, "billed", 220.5]);
  await assert.rejects(put(order, food), /already closed/);
  await open(one); // the table is free again
  await cancelSale(String((await Sale.findOne())._id));
  assert.equal((await view()).closed[0].status, "billCancelled");
});

test("a table has one open order, takeaway has many", async () => {
  const [one, two] = await tables("Table 1", "Table 2");
  const both = await Promise.allSettled([open(one), open(one)]);
  assert.deepEqual(both.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  assert.match(both.find((r) => r.status === "rejected").reason.message, /already has an open order/);
  const away = await Promise.all([open(), open(), open()]);
  assert.equal(new Set((await TableOrder.find().lean()).map((o) => o.number)).size, 4);
  const requestId = newId();
  const twice = await Promise.all([service.openOrder({ requestId, tableId: two }, STAFF), service.openOrder({ requestId, tableId: two }, STAFF)]);
  assert.equal(String(twice[0]._id), String(twice[1]._id));
  await assert.rejects(service.moveOrder(away[0], one), /already has an open order/);
  await assert.rejects(service.openOrder({ requestId: "x" }, STAFF), /missing its ID/);
});

test("two waiters adding at once lose nothing, and an item added during billing stops the bill", async () => {
  const [food, order] = [await dosa(), await open()];
  await Promise.all(Array.from({ length: 5 }, () => put(order, food)));
  assert.equal((await view()).orders[0].units, 5);
  await Promise.allSettled([bill(order, 300), put(order, food)]);
  const saved = await TableOrder.findById(order).lean();
  const sales = await Sale.find().lean();
  // Either order of events is fine, but the bill and the order must agree.
  if (saved.status === "billed") assert.deepEqual([sales.length, sales[0].total, saved.items[0].quantity], [1, 300, 5]);
  else assert.deepEqual([sales.length, saved.items[0].quantity], [0, 6]);
});

test("nothing is promised twice, and a failed bill changes nothing", async () => {
  const [drink, a, b] = [await cola(3), await open(), await open()];
  await put(a, drink, 2);
  await assert.rejects(put(b, drink, 2), /Only 1 more of Cola left/);
  await put(b, drink);
  await assert.rejects(put(a, drink), /No more Cola left/);
  assert.equal((await view()).menu[0].left, 0);
  // Sold on the billing page meanwhile
  await createSale({ requestId: newId(), items: [{ productId: String(drink._id), quantity: 2 }] }, MANAGER);
  await assert.rejects(bill(a, 81), /Only 1 of Cola left/);
  assert.deepEqual([(await TableOrder.findById(a)).status, await Sale.countDocuments(), (await Product.findById(drink._id)).quantity], ["open", 1, 1]);
});

test("the bill is refused when the price is not the one that was seen", async () => {
  const [food, order] = [await dosa(), await open()];
  await assert.rejects(bill(order, 0), /Add an item/);
  await put(order, food);
  await Product.updateOne({ _id: food._id }, { price: 70 });
  await assert.rejects(bill(order, 60), /price changed/);
  await assert.rejects(service.billOrder(order, {}, MANAGER, PLACE), /latest total/);
  assert.equal(await Sale.countDocuments(), 0);
  await bill(order, 70);

  const next = await open();
  await put(next, food);
  await deleteProduct(String(food._id));
  assert.deepEqual((await view()).orders[0].items.map((i) => [i.name, i.price]), [["Dosa", null]]);
  await assert.rejects(bill(next, 0), /no longer exists/);
  await put(next, food, -1); // it can still be taken off
  assert.equal((await view()).orders[0].units, 0);
});

test("taking items off is remembered, and only a manager drops an order that had some", async () => {
  const [food, order] = [await dosa(), await open()];
  await put(order, food, 3);
  await put(order, food, -1);
  await assert.rejects(put(order, food, -3), /fewer units/);
  await put(order, food, -2);
  await assert.rejects(service.cancelOrder(order, STAFF), (error) => error.status === 403);
  await service.cancelOrder(order, MANAGER);
  const [closed] = (await view()).closed;
  assert.deepEqual([closed.status, closed.closedBy, closed.removed], ["cancelled", "Mani", [{ name: "Dosa", quantity: 1, by: "Sam" }, { name: "Dosa", quantity: 2, by: "Sam" }]]);
  await service.cancelOrder(await open(), STAFF); // nothing was on it
  for (const body of [{}, { change: 1 }, { productId: String(food._id), change: 0 }, { productId: String(food._id), change: 1.5 }, { productId: { $ne: 1 }, change: 1 }]) {
    await assert.rejects(service.changeItem(await open(), body, STAFF), (error) => error.status === 400);
  }
});

test("tables are checked, moved between and removed only when free", async () => {
  const [ten, two] = await tables("Table 10", "Table 2");
  await assert.rejects(tables("table 2"), /already have a table/);
  await assert.rejects(tables("New", "new"), /already have a table/);
  assert.equal(await DiningTable.countDocuments(), 2); // all or none
  for (const names of [[], [""], ["x".repeat(31)], [{ $gt: "" }], "Table"]) await assert.rejects(service.addTables({ names }), /table name/);
  assert.deepEqual((await view()).tables.map((t) => t.name), ["Table 2", "Table 10"]);
  const order = await open(ten);
  await assert.rejects(service.removeTable(ten), /has an open order/);
  assert.equal((await service.moveOrder(order, two)).place, "Table 2");
  await service.removeTable(ten);
  assert.match((await service.moveOrder(order, null)).place, /Takeaway/);
  await assert.rejects(service.moveOrder(order, ten), /no longer in your list/);
});

test("staff see no past orders, other businesses see nothing, and the counts agree", async () => {
  const [[one], food] = [await tables("Table 1", "Table 2"), await dosa()];
  const order = await open(one);
  await put(order, food, 2);
  await service.cancelOrder(await open(), MANAGER);
  const seen = await service.getOverview(PLACE, STAFF);
  assert.deepEqual([seen.closed, seen.staff, seen.orders.length], [[], [], 1]);
  assert.equal("costPrice" in seen.menu[0], false);
  const { open: longest, ...counts } = await service.summariseOpenOrders();
  assert.deepEqual([counts, longest.map((o) => o.total)], [{ tables: 2, busy: 1, takeaway: 0, total: 120 }, [120]]);
  await runAsBusiness(new mongoose.Types.ObjectId(), async () => {
    const other = await view();
    assert.deepEqual([other.orders, other.tables, other.menu], [[], [], []]);
    for (const attempt of [() => put(order, food), () => bill(order, 120), () => service.cancelOrder(order, MANAGER), () => service.moveOrder(order, null)]) await assert.rejects(attempt, /not found/);
    await assert.rejects(open(one), /no longer in your list/);
    await assert.rejects(service.removeTable(one), /no longer in your list/);
  });
});

test("questions about tables are told apart from other questions", () => {
  for (const q of ["how many open orders?", "which tables are free?", "how many tables are empty", "unbilled orders", "how many tables are busy"]) assert.equal(asksAboutTables(q), true, q);
  for (const q of ["open purchase orders", "what should I order?", "top selling items", "supplier orders waiting"]) assert.equal(asksAboutTables(q), false, q);
});
