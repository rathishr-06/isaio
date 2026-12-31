// Uses its own database on the local MongoDB. Your real data is never touched.
const { testAsBusiness } = require("./helpers");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Customer = require("../src/models/Customer");
const Product = require("../src/models/Product");
const Sale = require("../src/models/Sale");
const StockMovement = require("../src/models/StockMovement");
const service = require("../src/services/customerService");
const { createProduct } = require("../src/services/productService");
const { createSale, cancelSale } = require("../src/services/salesService");
const { listSales, summarise } = require("../src/services/salesReportService");
const { runAsBusiness } = require("../src/utils/tenant");

const test = testAsBusiness();
const MODELS = [Customer, Product, Sale, StockMovement];
let nextId = 0;
const sell = (product, quantity, customer) =>
  createSale({ requestId: `customer-test-${nextId++}`, items: [{ productId: String(product._id), quantity }], customerId: customer ? String(customer._id) : null });
const pen = () => createProduct({ name: "Pen", category: "Stationery", price: 10, quantity: 100 });

test.before(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/isaii_test_customers?replicaSet=rs0", { serverSelectionTimeoutMS: 5000 });
  await Promise.all(MODELS.map((model) => model.init()));
});
test.beforeEach(() => Promise.all(MODELS.map((model) => model.deleteMany({}))));
test.after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test("one phone number belongs to one person in a business", async () => {
  const lakshmi = await service.createCustomer({ name: " Lakshmi ", phone: "+91 98765 43210", email: "L@Example.com" });
  assert.deepEqual([lakshmi.name, lakshmi.phone, lakshmi.email], ["Lakshmi", "9876543210", "l@example.com"]);
  await assert.rejects(service.createCustomer({ name: "Other", phone: "098765 43210" }), /already saved for Lakshmi/);
  const ravi = await service.createCustomer({ name: "Ravi" });
  await service.createCustomer({ name: "Ravi" }); // no numbers, so both are kept
  await assert.rejects(service.updateCustomer(String(ravi._id), { name: "Ravi", phone: "9876543210" }), /already saved/);
  const elsewhere = await runAsBusiness(new mongoose.Types.ObjectId(), async () => await service.createCustomer({ name: "X", phone: "9876543210" }));
  assert.equal(elsewhere.phone, "9876543210");
  for (const bad of [{}, { name: " " }, { name: "A", phone: "call me" }, { name: "A", email: "nope" }, { name: { $gt: "" } }]) {
    await assert.rejects(service.createCustomer(bad), service.CustomerError);
  }
});

test("purchase history follows the sales and leaves out cancelled ones", async () => {
  const item = await pen();
  const [a, b] = [await service.createCustomer({ name: "Anitha" }), await service.createCustomer({ name: "Balu" })];
  await sell(item, 3, a);
  await sell(item, 1, a);
  await cancelSale(String((await sell(item, 50, b))._id));
  await sell(item, 2);

  const list = await service.listCustomers();
  assert.deepEqual(list.customers.map((c) => [c.name, c.spent, c.purchases]), [["Anitha", 40, 2], ["Balu", 0, 0]]);
  assert.deepEqual([list.count, list.recent, list.returning], [2, 1, 1]);
  const detail = await service.getCustomer(String(a._id));
  assert.deepEqual([detail.spent, detail.average, detail.sales.length, detail.sales[0].items[0].name], [40, 20, 2, "Pen"]);
  assert.equal("unitCost" in detail.sales[0].items[0], false);
  const cancelled = await service.getCustomer(String(b._id));
  assert.deepEqual([cancelled.spent, cancelled.sales.length, Boolean(cancelled.sales[0].cancelledAt)], [0, 1, true]);
  assert.deepEqual((await listSales(10)).map((s) => s.customer?.name ?? null), [null, "Balu", "Anitha", "Anitha"]);

  const summary = await service.summariseCustomers("month");
  assert.deepEqual([summary.buyers, summary.unnamed, summary.top], [1, 1, [{ name: "Anitha", spent: 40, purchases: 2 }]]);
});

test("a sale needs a real person from the same business", async () => {
  const item = await pen();
  const stranger = await runAsBusiness(new mongoose.Types.ObjectId(), async () => await service.createCustomer({ name: "Stranger" }));
  await assert.rejects(sell(item, 1, stranger), /no longer in your list/);
  await assert.rejects(sell(item, 1, { _id: "nonsense" }), /valid customer/);
  assert.equal((await Product.findById(item._id)).quantity, 100);
  await assert.rejects(service.getCustomer(String(stranger._id)), /no longer/);
  await assert.rejects(service.deleteCustomer(String(stranger._id)), /no longer/);
});

test("deleting someone removes their details, but no sale or total changes", async () => {
  const item = await pen();
  const a = await service.createCustomer({ name: "Anitha", phone: "9876543210" });
  await sell(item, 3, a);
  await service.deleteCustomer(String(a._id));
  assert.equal(await Customer.countDocuments({}), 0);
  assert.equal((await Sale.findOne({})).customer, null);
  assert.equal((await summarise("month")).revenue, 30);
});

test("search finds part of a name or number and treats symbols as text", async () => {
  await service.createCustomer({ name: "Lakshmi (Anna Nagar)", phone: "9876543210" });
  for (const text of ["laksh", "(anna", "98765 43", "+91 98765"]) assert.equal((await service.pickCustomers(text)).length, 1, text);
  for (const text of ["", "l", ".*", undefined, ["la"], { $ne: "" }]) assert.equal((await service.pickCustomers(text)).length, 0);
  assert.equal((await service.listCustomers({ search: "zzz" })).found, 0);
});
