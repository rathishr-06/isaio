const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const Customer = require("../models/Customer");
const Sale = require("../models/Sale");
const Subscription = require("../models/Subscription");
const { AppointmentError, readTime } = require("./appointmentService");
const { sellsPlans, takesAppointments } = require("../config/businessTypes");
const { dayKey, minuteOfDay } = require("../utils/shopTime");

// What a customer sees after signing in.
// `customerId` always comes from their login, never from the request.

const LIST_LIMIT = 50;
const MAX_OPEN_REQUESTS = 3;
const REQUEST_MINUTES = 15; // the clinic sets the real length when it confirms

class PortalError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function getBills(customerId) {
  const sales = await Sale.find({ customer: customerId })
    .sort({ soldAt: -1, _id: -1 })
    .limit(LIST_LIMIT)
    .lean();

  return sales.map((sale) => ({
    _id: sale._id,
    soldAt: sale.soldAt,
    total: sale.total,
    cancelled: sale.cancelledAt !== null,
    items: sale.items.map((item) => ({
      name: item.name,
      quantity: item.quantity,
      subtotal: item.subtotal,
    })),
  }));
}

function planStatus(plan, today) {
  if (plan.cancelledAt) return "cancelled";
  if (plan.endsOn < today) return "ended";
  if (plan.startsOn > today) return "upcoming";
  return "active";
}

async function getPlans(customerId, today) {
  const plans = await Subscription.find({ customer: customerId })
    .sort({ endsOn: -1, _id: -1 })
    .limit(LIST_LIMIT)
    .lean();

  return plans.map((plan) => ({
    _id: plan._id,
    name: plan.planName,
    startsOn: plan.startsOn,
    endsOn: plan.endsOn,
    status: planStatus(plan, today),
  }));
}

async function getAppointments(customerId, today) {
  const appointments = await Appointment.find({ customer: customerId })
    .sort({ date: -1, start: -1 })
    .limit(LIST_LIMIT)
    .populate("employee", "name")
    .lean();

  return appointments.map((appointment) => {
    const unanswered = appointment.status === "requested" && appointment.date < today;
    return {
      _id: appointment._id,
      date: appointment.date,
      start: appointment.start,
      status: unanswered ? "notConfirmed" : appointment.status,
      with: appointment.employee ? appointment.employee.name : "",
    };
  });
}

async function getMyPage(customerId, business, now = new Date()) {
  const customer = await Customer.findById(customerId).select("name phone email").lean();
  if (!customer) throw new PortalError(403, "This login is no longer linked to a customer");

  const today = dayKey(now);
  const [bills, plans, appointments] = await Promise.all([
    getBills(customerId),
    sellsPlans(business) ? getPlans(customerId, today) : null,
    takesAppointments(business) ? getAppointments(customerId, today) : null,
  ]);
  return { today, name: customer.name, phone: customer.phone, email: customer.email, bills, plans, appointments };
}

// Asks for a time. It takes no slot until the clinic confirms it.
async function requestAppointment(customerId, body, now = new Date()) {
  const { requestId, date, time } = body || {};
  if (typeof requestId !== "string" || !/^[\w-]{8,64}$/.test(requestId)) {
    throw new PortalError(400, "The request is missing its ID");
  }
  const when = readTime({ date, time, minutes: REQUEST_MINUTES }, now);
  if (when.date === dayKey(now) && when.start <= minuteOfDay(now)) {
    throw new PortalError(400, "Choose a time later than now");
  }

  return mongoose.connection.transaction(async (session) => {
    // Updating the customer makes two requests at the same moment wait for each other.
    const customer = await Customer.findByIdAndUpdate(customerId, { updatedAt: now }, { session });
    if (!customer) throw new PortalError(403, "This login is no longer linked to a customer");

    // The same click sent twice
    const saved = await Appointment.findOne({ requestId, customer: customerId }).session(session);
    if (saved) return { _id: saved._id };

    const waiting = await Appointment.countDocuments({
      customer: customerId,
      status: "requested",
      date: { $gte: dayKey(now) },
    }).session(session);
    if (waiting >= MAX_OPEN_REQUESTS) {
      throw new PortalError(409, `You already have ${MAX_OPEN_REQUESTS} requests waiting for an answer`);
    }

    const [appointment] = await Appointment.create(
      [{ ...when, requestId, customer: customerId, status: "requested" }],
      { session },
    );
    return { _id: appointment._id };
  });
}

// Only a request can be taken back here. For a confirmed time, the customer contacts the clinic.
async function withdrawRequest(customerId, appointmentId) {
  if (!mongoose.isObjectIdOrHexString(appointmentId)) {
    throw new PortalError(404, "This request was not found");
  }
  const request = await Appointment.findOneAndUpdate(
    { _id: appointmentId, customer: customerId, status: "requested" },
    { status: "cancelled" },
  );
  if (!request) throw new PortalError(409, "This request was already answered. Refresh the page");
  return { _id: request._id };
}

module.exports = { PortalError, AppointmentError, getMyPage, requestAppointment, withdrawRequest };
