const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const Customer = require("../models/Customer");
const Employee = require("../models/Employee");
const Product = require("../models/Product");
const { createSale } = require("./salesService");
const { hasModule, sellsPlans } = require("../config/businessTypes");
const { addDays, dayKey, isRealDate } = require("../utils/shopTime");

class AppointmentError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const isId = (value) => typeof value === "string" && mongoose.isObjectIdOrHexString(value);
const TAKES_TIME = ["booked", "arrived", "done"];
// What each status may change to. A wrong click can be undone, a cancelled booking is made again.
const NEXT = {
  requested: ["cancelled"], // confirming sets the time too, so it goes through reschedule
  booked: ["arrived", "done", "missed", "cancelled"],
  arrived: ["booked", "done", "cancelled"],
  done: ["arrived"],
  missed: ["booked"],
  cancelled: [],
};
const clock = (start) => `${Math.floor(start / 60) % 12 || 12}:${String(start % 60).padStart(2, "0")} ${start < 720 ? "am" : "pm"}`;

function readTime({ date, time, minutes }, now) {
  const today = dayKey(now);
  if (typeof date !== "string" || !isRealDate(date) || date < today || date > addDays(today, 366)) {
    throw new AppointmentError(400, "Choose a day from today to a year ahead");
  }
  if (typeof time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new AppointmentError(400, "Choose a time");
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 480) throw new AppointmentError(400, "Enter a length between 5 and 480 minutes");
  const [hours, mins] = time.split(":").map(Number);
  const start = hours * 60 + mins;
  if (start + minutes > 1440) throw new AppointmentError(400, "The appointment must end before midnight");
  return { date, start, minutes };
}

// Refuses a time when the doctor or the patient is already busy. Touching both records first makes
// two bookings at the same moment wait for each other, so they can't both take one slot.
async function checkFree({ _id, customer, employee, date, start, minutes }, session) {
  const touch = { $set: { updatedAt: new Date() } };
  const person = await Customer.findByIdAndUpdate(customer, touch, { session }).select("name").lean();
  if (!person) throw new AppointmentError(404, "This person is no longer in your list. Choose again");
  const staff = employee && (await Employee.findOneAndUpdate({ _id: employee, active: true }, touch, { session }).select("name").lean());
  if (employee && !staff) throw new AppointmentError(404, "That staff member is no longer active. Choose someone else");

  const sameDay = await Appointment.find({
    _id: { $ne: _id },
    date,
    status: { $in: TAKES_TIME },
    start: { $lt: start + minutes },
    $or: [{ customer }, ...(employee ? [{ employee }] : [])],
  })
    .sort({ start: 1 })
    .session(session)
    .lean();
  const clash = sameDay.find((other) => other.start + other.minutes > start);
  if (clash) {
    const busy = employee && String(clash.employee) === String(employee) ? staff.name : person.name;
    throw new AppointmentError(409, `${busy} already has an appointment from ${clock(clash.start)} to ${clock((clash.start + clash.minutes) % 1440)}`);
  }
}

const readStaff = (employeeId) => {
  if (employeeId === undefined || employeeId === null || employeeId === "") return null;
  if (!isId(employeeId)) throw new AppointmentError(400, "Choose a valid staff member");
  return employeeId;
};

async function book(body, now = new Date()) {
  const { requestId, customerId, employeeId } = body || {};
  if (typeof requestId !== "string" || !/^[\w-]{8,64}$/.test(requestId)) throw new AppointmentError(400, "The request is missing its ID");
  if (!isId(customerId)) throw new AppointmentError(400, "Choose who the appointment is for");
  const details = { customer: customerId, employee: readStaff(employeeId), ...readTime(body, now) };
  const saved = () => Appointment.findOne({ requestId }).lean();
  const existing = await saved();
  if (existing) return existing;
  try {
    return await mongoose.connection.transaction(async (session) => {
      await checkFree(details, session);
      const [appointment] = await Appointment.create([{ ...details, requestId }], { session });
      return appointment.toObject();
    });
  } catch (error) {
    // The same request arrived twice at once. The other one saved it.
    const twin = error.code === 11000 || error.status === 409 ? await saved() : null;
    if (twin) return twin;
    throw error;
  }
}

async function find(id, session) {
  const appointment = isId(id) ? await Appointment.findById(id).session(session ?? null) : null;
  if (!appointment) throw new AppointmentError(404, "This appointment was not found");
  return appointment;
}

// Moves an appointment to another time or person. One that was missed is booked again,
// and one a customer asked for is confirmed.
function reschedule(id, body, now = new Date()) {
  const changes = { employee: readStaff(body?.employeeId), ...readTime(body || {}, now) };
  return mongoose.connection.transaction(async (session) => {
    const appointment = await find(id, session);
    if (!["requested", "booked", "missed"].includes(appointment.status)) throw new AppointmentError(409, "Only a booked or missed appointment can be moved");
    appointment.set({ ...changes, status: "booked" });
    await checkFree(appointment, session);
    await appointment.save({ session });
    return appointment.toObject();
  });
}

async function activeBill(appointment, session) {
  await appointment.populate({ path: "bills", select: "total cancelledAt", options: { session } });
  return appointment.bills.find((sale) => !sale.cancelledAt) || null;
}

function setStatus(id, status, now = new Date()) {
  return mongoose.connection.transaction(async (session) => {
    const appointment = await find(id, session);
    if (appointment.status === status) return appointment.toObject();
    if (typeof status !== "string" || !NEXT[appointment.status].includes(status)) {
      throw new AppointmentError(409, `An appointment marked ${appointment.status} can't be changed that way. Refresh the page`);
    }
    if (["arrived", "done", "missed"].includes(status) && appointment.date > dayKey(now)) {
      throw new AppointmentError(400, "This appointment is on a later day");
    }
    if (["booked", "cancelled"].includes(status) && (await activeBill(appointment, session))) {
      throw new AppointmentError(409, "This visit has a bill. Cancel the bill first");
    }
    // A missed one gave up its time, so someone else may have it now.
    if (appointment.status === "missed" && appointment.customer) await checkFree(appointment, session);
    appointment.status = status;
    await appointment.save({ session });
    return appointment.toObject();
  });
}

// Records the fee as an ordinary sale. The sale's ID comes from the visit, so two clicks make one bill.
async function bill(id, body, user, business) {
  const serviceId = body?.serviceId;
  if (!isId(serviceId) || !(await Product.exists({ _id: serviceId, type: "service" }))) throw new AppointmentError(400, "Choose a service");
  for (;;) {
    const appointment = await find(id);
    if (!["arrived", "done"].includes(appointment.status)) throw new AppointmentError(409, "Mark the person as arrived first");
    if (await activeBill(appointment)) throw new AppointmentError(409, "This visit already has a bill");
    const made = appointment.bills.length;
    const doctor = appointment.employee && (await Employee.exists({ _id: appointment.employee, active: true }));
    const sale = await createSale(
      {
        requestId: `visit-${appointment._id}-${made}`,
        customerId: appointment.customer && String(appointment.customer),
        employeeId: doctor ? String(appointment.employee) : null,
        items: [{ productId: serviceId, quantity: 1 }],
      },
      user,
      { plans: sellsPlans(business) },
    );
    await Appointment.updateOne({ _id: id, bills: { $size: made } }, { $push: { bills: sale._id } });
    // Found one from an interrupted try that was cancelled since, so it is noted and a new one made.
    if (!sale.cancelledAt) return { total: sale.total };
  }
}

// One day's list. Staff see this too, so it holds only what the front desk needs.
async function getDay(date, business, now = new Date()) {
  const today = dayKey(now);
  const day = date === undefined ? today : date;
  if (typeof day !== "string" || !isRealDate(day)) throw new AppointmentError(400, "Choose a valid day");
  const [rows, requests, staff, services, counts] = await Promise.all([
    Appointment.find({ date: day, status: { $ne: "requested" } })
      .sort({ start: 1, _id: 1 })
      .populate("customer", "name phone")
      .populate("employee", "name")
      .populate("bills", "total cancelledAt")
      .lean(),
    Appointment.find({ status: "requested", date: { $gte: today } })
      .sort({ date: 1, start: 1, _id: 1 })
      .populate("customer", "name phone")
      .lean(),
    hasModule(business, "employees") ? Employee.find({ active: true }).select("name role").sort({ name: 1 }).lean() : [],
    Product.find({ type: "service" }).select("name price").sort({ name: 1 }).lean(),
    Appointment.aggregate([
      { $match: { date: { $gte: today, $lte: addDays(today, 6) }, status: { $in: TAKES_TIME } } },
      { $group: { _id: "$date", count: { $sum: 1 } } },
    ]),
  ]);
  const byDay = new Map(counts.map((row) => [row._id, row.count]));
  return {
    today,
    date: day,
    staff,
    services,
    week: Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((key) => ({ date: key, count: byDay.get(key) || 0 })),
    // Asked for by customers and not answered yet, on any day
    requests: requests.map(({ _id, customer, date: wanted, start, minutes }) => ({
      _id,
      customer: customer && { name: customer.name, phone: customer.phone },
      date: wanted,
      start,
      minutes,
    })),
    appointments: rows.map(({ _id, customer, employee, start, minutes, status, bills }) => ({
      _id,
      customer: customer && { name: customer.name, phone: customer.phone },
      employee: employee && { _id: employee._id, name: employee.name },
      start,
      minutes,
      status,
      billed: bills.find((sale) => !sale.cancelledAt)?.total ?? null,
    })),
  };
}

// Counts for the dashboard and the assistant. Only `next` names people, for the dashboard.
async function summariseAppointments(now = new Date()) {
  const today = dayKey(now);
  const requests = await Appointment.countDocuments({ status: "requested", date: { $gte: today } });
  const rows = await Appointment.find({ date: { $gte: today, $lte: addDays(today, 6) }, status: { $nin: ["requested", "cancelled"] } })
    .sort({ date: 1, start: 1, _id: 1 })
    .populate("customer", "name")
    .populate("employee", "name")
    .populate("bills", "cancelledAt")
    .lean();
  const onToday = rows.filter((row) => row.date === today);
  const having = (status) => onToday.filter((row) => row.status === status);
  const coming = rows.filter((row) => row.status !== "missed");
  const byStaff = new Map();
  for (const row of onToday.filter((one) => one.status !== "missed")) {
    const name = row.employee?.name || "";
    byStaff.set(name, (byStaff.get(name) || 0) + 1);
  }
  return {
    requests,
    today: onToday.length,
    booked: having("booked").length,
    arrived: having("arrived").length,
    done: having("done").length,
    missed: having("missed").length,
    unbilled: having("done").filter((row) => row.bills.every((sale) => sale.cancelledAt)).length,
    tomorrow: coming.filter((row) => row.date === addDays(today, 1)).length,
    week: coming.length,
    byStaff: [...byStaff].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    next: [...having("arrived"), ...having("booked")]
      .slice(0, 5)
      .map((row) => ({ id: String(row._id), name: row.customer?.name || "", staff: row.employee?.name || "", start: row.start, status: row.status })),
  };
}

module.exports = { AppointmentError, readTime, book, reschedule, setStatus, bill, getDay, summariseAppointments };
