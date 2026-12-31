// Uses its own database on the local MongoDB. Your real data is never touched.
const { testAsBusiness } = require("./helpers");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Employee = require("../src/models/Employee");
const Product = require("../src/models/Product");
const Sale = require("../src/models/Sale");
const StockMovement = require("../src/models/StockMovement");
const { createProduct } = require("../src/services/productService");
const { createSale, cancelSale } = require("../src/services/salesService");
const service = require("../src/services/employeeService");

const test = testAsBusiness();
const MODELS = [Employee, Product, Sale, StockMovement];
const priya = { name: "Priya", role: "Cashier", department: "Counter", phone: "+91 98765 43210", salary: 15000, joinedOn: "2026-01-05" };
let nextId = 0;
const sell = (product, quantity, employeeId) =>
  createSale({ requestId: `staff-test-${nextId++}`, items: [{ productId: String(product._id), quantity }], employeeId });

test.before(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/isaii_test_employees?replicaSet=rs0", {
    serverSelectionTimeoutMS: 5000,
  });
  await Promise.all(MODELS.map((model) => model.init()));
});
test.beforeEach(() => Promise.all(MODELS.map((model) => model.deleteMany({}))));
test.after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test("employees can be added, edited and marked as left", async () => {
  const saved = await service.createEmployee(priya);
  assert.equal(saved.active, true);
  assert.equal((await service.updateEmployee(String(saved._id), { name: "Priya R", role: "Manager" })).role, "Manager");
  assert.equal((await service.setActive(String(saved._id), false)).active, false);
  await assert.rejects(service.updateEmployee("nonsense", priya), /not found/);
});

test("invalid employee details are rejected", async () => {
  for (const [change, message] of [
    [{ name: " " }, /name/],
    [{ role: "" }, /role/],
    [{ phone: "call me" }, /phone/],
    [{ salary: -1 }, /salary/],
    [{ salary: "15000" }, /salary/],
    [{ joinedOn: "2026-02-30" }, /joining date/],
    [{ joinedOn: "2999-01-01" }, /joining date/],
  ]) {
    await assert.rejects(async () => service.createEmployee({ ...priya, ...change }), message);
  }
  assert.equal(await Employee.countDocuments(), 0);
});

test("performance follows who made each sale and ignores cancelled sales", async () => {
  const pen = await createProduct({ name: "Pen", category: "Stationery", price: 10, quantity: 100 });
  const [a, b] = [await service.createEmployee(priya), await service.createEmployee({ ...priya, name: "Ravi" })];
  await sell(pen, 3, String(a._id));
  await sell(pen, 4, String(a._id));
  const cancelled = await sell(pen, 50, String(b._id));
  await cancelSale(String(cancelled._id));
  await sell(pen, 2);

  const { staff, unassigned } = await service.summariseStaff("month");
  assert.deepEqual(staff.map((p) => [p.name, p.revenue, p.sales, p.averageSale]), [["Priya", 70, 2, 35], ["Ravi", 0, 0, 0]]);
  assert.deepEqual([unassigned.revenue, unassigned.sales], [20, 1]);
});

test("someone who left keeps their sales but can't be given new ones", async () => {
  const pen = await createProduct({ name: "Pen", category: "Stationery", price: 10, quantity: 10 });
  const employee = await service.createEmployee(priya);
  assert.equal((await sell(pen, 1, String(employee._id))).employeeName, "Priya");
  await service.setActive(String(employee._id), false);
  await assert.rejects(sell(pen, 1, String(employee._id)), /no longer active/);
  await assert.rejects(sell(pen, 1, "nonsense"), /valid staff/);
  assert.equal((await Product.findById(pen._id)).quantity, 9);
  assert.equal((await service.summariseStaff("month")).staff[0].revenue, 10);
});
