// Uses its own database on the local MongoDB. Your real data is never touched.
const { testAsBusiness } = require("./helpers");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Appointment = require("../src/models/Appointment");
const Customer = require("../src/models/Customer");
const Employee = require("../src/models/Employee");
const Product = require("../src/models/Product");
const Sale = require("../src/models/Sale");
const StockMovement = require("../src/models/StockMovement");
const Subscription = require("../src/models/Subscription");
const service = require("../src/services/appointmentService");
const { createCustomer, deleteCustomer } = require("../src/services/customerService");
const { createEmployee, setActive } = require("../src/services/employeeService");
const { createProduct } = require("../src/services/productService");
const { cancelSale } = require("../src/services/salesService");
const { summarise } = require("../src/services/salesReportService");
const { addDays, dayKey } = require("../src/utils/shopTime");
const { runAsBusiness } = require("../src/utils/tenant");

const test = testAsBusiness();
const MODELS = [Appointment, Customer, Employee, Product, Sale, StockMovement, Subscription];
const CLINIC = { type: "Clinic" };
const today = () => dayKey(new Date());
let nextId = 0;
const newId = () => `visit-test-${nextId++}`;
const patient = (name) => createCustomer({ name });
const doctor = (name = "Dr Devi") => createEmployee({ name, role: "Doctor" });
const book = (person, time, over = {}) =>
  service.book({ requestId: newId(), customerId: String(person._id), date: today(), time, minutes: 15, ...over });
const withDoctor = (person) => ({ employeeId: String(person._id) });
const id = (record) => String(record._id);

test.before(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/isaii_test_appointments?replicaSet=rs0", { serverSelectionTimeoutMS: 5000 });
  await Promise.all(MODELS.map((model) => model.init()));
});
test.beforeEach(() => Promise.all(MODELS.map((model) => model.deleteMany({}))));
test.after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test("nothing medical can be stored, even when it is sent", async () => {
  const fields = Object.keys(Appointment.schema.paths).sort();
  assert.deepEqual(fields, ["__v", "_id", "bills", "business", "createdAt", "customer", "date", "employee", "minutes", "requestId", "start", "status", "updatedAt"]);
  const saved = await book(await patient("Asha"), "10:00", { reason: "Fever", notes: "Diabetic", diagnosis: "x" });
  assert.doesNotMatch(JSON.stringify(await Appointment.collection.findOne({ _id: saved._id })), /Fever|Diabetic|reason|notes|diagnosis/);
});

test("one doctor or one patient can't be in two places at once", async () => {
  const [asha, balu, devi, ravi] = [await patient("Asha"), await patient("Balu"), await doctor(), await doctor("Dr Ravi")];
  await book(asha, "10:00", { minutes: 30, ...withDoctor(devi) });
  for (const [time, minutes] of [["10:00", 30], ["10:29", 5], ["09:45", 20], ["09:00", 120], ["10:10", 5]]) {
    await assert.rejects(book(balu, time, { minutes, ...withDoctor(devi) }), /Dr Devi already has an appointment from 10:00 am to 10:30 am/);
  }
  await book(balu, "10:30", withDoctor(devi)); // touching times are fine
  await book(balu, "09:45", withDoctor(devi));
  await assert.rejects(book(asha, "10:15", withDoctor(ravi)), /Asha already has/);
  await book(asha, "10:00", { date: addDays(today(), 1), ...withDoctor(devi) });
});

test("two people taking one slot at the same moment, and one person clicking twice", async () => {
  const [asha, balu, devi] = [await patient("Asha"), await patient("Balu"), await doctor()];
  const both = await Promise.allSettled([book(asha, "11:00", withDoctor(devi)), book(balu, "11:05", withDoctor(devi))]);
  assert.deepEqual(both.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  assert.equal(both.find((r) => r.status === "rejected").reason.status, 409);
  const requestId = newId();
  const [a, b] = await Promise.all([book(asha, "15:00", { requestId }), book(asha, "15:00", { requestId })]);
  assert.equal(id(a), id(b));
  assert.equal(await Appointment.countDocuments(), 2);
});

test("details are checked", async () => {
  const asha = await patient("Asha");
  const bad = [{ date: addDays(today(), -1) }, { date: "2026-02-30" }, { date: addDays(today(), 400) }, { date: { $gt: "" } }, { time: "25:00" }, { time: 10 }, { minutes: 4 }, { minutes: 15.5 }, { time: "23:50" }, { customerId: "x" }, { employeeId: "x" }, { employeeId: { $ne: null } }, { requestId: "" }];
  for (const over of bad) await assert.rejects(book(asha, "10:00", over), (error) => error.status === 400, JSON.stringify(over));
  const left = await doctor();
  await setActive(id(left), false);
  await assert.rejects(book(asha, "10:00", withDoctor(left)), /no longer active/);
  assert.equal((await book(asha, "23:45")).start, 1425);
});

test("the status follows the visit, and a freed time can be taken", async () => {
  const [asha, balu, devi] = [await patient("Asha"), await patient("Balu"), await doctor()];
  const visit = await book(asha, "10:00", withDoctor(devi));
  await service.setStatus(id(visit), "arrived");
  await assert.rejects(service.reschedule(id(visit), { date: today(), time: "12:00", minutes: 15 }), /booked or missed/);
  await service.setStatus(id(visit), "booked"); // a wrong click
  await service.setStatus(id(visit), "missed");
  const taken = await book(balu, "10:00", withDoctor(devi));
  await assert.rejects(service.setStatus(id(visit), "booked"), /already has/);
  const moved = await service.reschedule(id(visit), { date: today(), time: "10:15", minutes: 15, ...withDoctor(devi) });
  assert.deepEqual([moved.status, moved.start], ["booked", 615]);
  await assert.rejects(service.reschedule(id(visit), { date: today(), time: "10:05", minutes: 15, ...withDoctor(devi) }), /already has/);
  await service.reschedule(id(visit), { date: today(), time: "10:20", minutes: 15, ...withDoctor(devi) }); // overlaps only itself
  await service.setStatus(id(taken), "cancelled");
  for (const status of ["booked", "nonsense", { $ne: 1 }]) await assert.rejects(service.setStatus(id(taken), status), /can't be changed/);
  const later = await book(balu, "10:00", { date: addDays(today(), 2) });
  await assert.rejects(service.setStatus(id(later), "done"), /later day/);
});

test("a visit makes one bill, and a cancelled bill can be made again", async () => {
  const [asha, devi] = [await patient("Asha"), await doctor()];
  const fee = await createProduct({ name: "Consultation", type: "service", category: "Fees", price: 300 });
  const goods = await createProduct({ name: "Bandage", category: "Items", price: 20, quantity: 5 });
  const visit = await book(asha, "10:00", withDoctor(devi));
  const bill = (serviceId = id(fee)) => service.bill(id(visit), { serviceId }, { role: "owner" }, CLINIC);
  await assert.rejects(bill(), /arrived first/);
  await service.setStatus(id(visit), "arrived");
  await assert.rejects(bill(id(goods)), /Choose a service/);
  await Promise.allSettled([bill(), bill()]);
  await assert.rejects(bill(), /already has a bill/);
  const sale = await Sale.findOne().lean();
  assert.deepEqual([await Sale.countDocuments(), sale.total, id(sale.customer ? { _id: sale.customer } : {}), sale.employeeName], [1, 300, id(asha), "Dr Devi"]);
  await assert.rejects(service.setStatus(id(visit), "cancelled"), /Cancel the bill first/);
  assert.equal((await service.getDay(undefined, CLINIC)).appointments[0].billed, 300);

  await cancelSale(id(sale));
  assert.equal((await service.getDay(undefined, CLINIC)).appointments[0].billed, null);
  await bill();
  assert.deepEqual([await Sale.countDocuments(), (await summarise("month")).revenue], [2, 300]);
});

test("a bill left from an interrupted try is found, not made twice", async () => {
  const fee = await createProduct({ name: "Consultation", type: "service", category: "Fees", price: 300 });
  const visit = await book(await patient("Asha"), "10:00");
  await service.setStatus(id(visit), "done");
  const bill = () => service.bill(id(visit), { serviceId: id(fee) }, { role: "owner" }, CLINIC);
  await bill();
  await Appointment.updateOne({ _id: visit._id }, { bills: [] });
  await bill();
  assert.equal(await Sale.countDocuments(), 1);
  await Appointment.updateOne({ _id: visit._id }, { bills: [] });
  await cancelSale(id(await Sale.findOne()));
  await bill();
  assert.equal(await Sale.countDocuments({ cancelledAt: null }), 1);
});

test("the day's list and the counts agree, and hold only what the front desk needs", async () => {
  const [asha, balu, devi] = [await createCustomer({ name: "Asha", phone: "9876543210", email: "a@example.com" }), await patient("Balu"), await doctor()];
  const first = await book(asha, "10:00", withDoctor(devi));
  await book(balu, "09:00");
  await service.setStatus(id(await book(balu, "12:00")), "cancelled");
  await service.setStatus(id(await book(balu, "13:00")), "missed");
  await book(asha, "10:00", { date: addDays(today(), 1) });
  await service.setStatus(id(first), "done");
  const day = await service.getDay(undefined, CLINIC);
  assert.deepEqual(day.appointments.map((a) => [a.customer.name, a.start, a.status]), [["Balu", 540, "booked"], ["Asha", 600, "done"], ["Balu", 720, "cancelled"], ["Balu", 780, "missed"]]);
  assert.deepEqual(day.appointments[1].customer, { name: "Asha", phone: "9876543210" });
  assert.deepEqual(day.staff.map((s) => Object.keys(s).sort()), [["_id", "name", "role"]]); // no salary or phone
  assert.deepEqual(day.week.map((d) => d.count), [2, 1, 0, 0, 0, 0, 0]);
  const summary = await service.summariseAppointments();
  assert.deepEqual([summary.today, summary.booked, summary.done, summary.missed, summary.unbilled, summary.tomorrow, summary.week], [3, 1, 1, 1, 1, 1, 3]);
  assert.deepEqual(summary.next.map((n) => n.name), ["Balu"]);
  await assert.rejects(service.getDay({ $gt: "" }, CLINIC), /valid day/);
});

test("other businesses see nothing, and a deleted patient's bookings are cancelled", async () => {
  const [asha, balu, devi] = [await patient("Asha"), await patient("Balu"), await doctor()];
  const visit = await book(asha, "10:00", withDoctor(devi));
  await runAsBusiness(new mongoose.Types.ObjectId(), async () => {
    assert.deepEqual((await service.getDay(undefined, CLINIC)).appointments, []);
    await assert.rejects(service.setStatus(id(visit), "cancelled"), /not found/);
    await assert.rejects(book(asha, "10:00"), /no longer in your list/);
    await assert.rejects(book(await patient("Own"), "10:00", withDoctor(devi)), /no longer active/);
  });
  await deleteCustomer(id(asha));
  const kept = await Appointment.findById(visit._id).lean();
  assert.deepEqual([kept.customer, kept.status], [null, "cancelled"]);
  await book(balu, "10:00", withDoctor(devi));
});
