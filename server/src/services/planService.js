const mongoose = require("mongoose");
const Customer = require("../models/Customer");
const Product = require("../models/Product");
const Subscription = require("../models/Subscription");
const { createProduct, validateDetails } = require("./productService");
const { createSale } = require("./salesService");
const { listMembers, startSubscription } = require("./subscriptionService");
const { addDays, dayKey, isRealDate } = require("../utils/shopTime");

class PlanError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const isId = (value) => typeof value === "string" && mongoose.isObjectIdOrHexString(value);
const LONGEST = { month: 60, day: 1000 };

function readDuration(body) {
  const { count, unit } = body?.duration || {};
  if (!Object.hasOwn(LONGEST, unit)) throw new PlanError(400, "Choose months or days");
  if (!Number.isInteger(count) || count < 1 || count > LONGEST[unit]) throw new PlanError(400, `Enter between 1 and ${LONGEST[unit]} ${unit}s`);
  return { count, unit };
}

// A plan is a service with a duration, so its fees count in sales, profit and reports like anything else sold.
async function createPlan(body) {
  const duration = readDuration(body);
  const { details } = validateDetails(body, true);
  return createProduct({ ...details, type: "service", duration });
}

// Also turns a service that is already sold into a plan. People keep the end date they have.
async function updatePlan(id, body) {
  const duration = readDuration(body);
  const { details } = validateDetails(body, true);
  const plan = isId(id) ? await Product.findOneAndUpdate({ _id: id, type: "service" }, { ...details, duration }, { returnDocument: "after", runValidators: true }) : null;
  if (!plan) throw new PlanError(404, "This plan no longer exists");
  return plan;
}

function readStart(startsOn, now) {
  if (startsOn === undefined || startsOn === "") return undefined;
  const today = dayKey(now);
  if (typeof startsOn !== "string" || !isRealDate(startsOn) || startsOn < addDays(today, -1100) || startsOn > addDays(today, 366)) {
    throw new PlanError(400, "Choose a start date within the last 3 years or the next year");
  }
  return startsOn;
}

// Gives a member a plan. Normally that records the payment as a sale. `alreadyPaid` is for people who
// paid before the business used this app: they get their dates, and no revenue is added.
async function enroll(body, user, now = new Date()) {
  const { requestId, customerId, planId, employeeId = null, alreadyPaid } = body || {};
  if (!isId(customerId)) throw new PlanError(400, "Choose a member");
  if (!isId(planId)) throw new PlanError(400, "Choose a plan");
  const startsOn = readStart(body.startsOn, now);
  const plan = await Product.findOne({ _id: planId, "duration.count": { $gt: 0 } }).lean();
  if (!plan) throw new PlanError(404, "This plan no longer exists");

  if (alreadyPaid !== true) {
    const sale = await createSale({ requestId, customerId, employeeId, items: [{ productId: planId, quantity: 1 }] }, user, { plans: true, startsOn });
    return Subscription.findOne({ sale: sale._id }).lean();
  }
  if (!startsOn) throw new PlanError(400, "Choose the day this plan started");
  if (typeof requestId !== "string" || !/^[\w-]{8,64}$/.test(requestId)) throw new PlanError(400, "The request is missing its ID");
  const saved = () => Subscription.findOne({ requestId }).lean();
  const existing = await saved();
  if (existing) return existing;
  try {
    const added = await mongoose.connection.transaction((session) => startSubscription({ customer: customerId, plan, startsOn, requestId }, session, now));
    if (!added) throw new PlanError(404, "This member is no longer in your list");
    return added;
  } catch (error) {
    if (error.code === 11000) return saved();
    throw error;
  }
}

// One that has a payment ends by cancelling the sale, so the money and the dates always agree.
async function cancelSubscription(id) {
  const found = isId(id) ? await Subscription.findById(id).lean() : null;
  if (!found) throw new PlanError(404, "This plan was not found");
  if (found.sale) throw new PlanError(409, "This one has a payment. Cancel the sale instead, and the plan ends with it");
  const cancelled = await Subscription.findOneAndUpdate({ _id: id, cancelledAt: null }, { cancelledAt: new Date() }, { returnDocument: "after" });
  if (!cancelled) throw new PlanError(409, "This plan is already cancelled");
  return cancelled;
}

async function getOverview(now = new Date()) {
  const [services, members] = await Promise.all([
    Product.find({ type: "service" }).select("name category price duration").sort({ price: 1, name: 1 }).lean(),
    listMembers(now),
  ]);
  return {
    today: dayKey(now),
    plans: services.filter((service) => service.duration?.count),
    services: services.filter((service) => !service.duration?.count), // can be made into plans
    members,
  };
}

async function getHistory(customerId) {
  if (!isId(customerId) || !(await Customer.exists({ _id: customerId }))) throw new PlanError(404, "This member is no longer in your list");
  return Subscription.find({ customer: customerId }).select("planName startsOn endsOn sale cancelledAt").sort({ startsOn: -1, _id: -1 }).lean();
}

module.exports = { PlanError, createPlan, updatePlan, enroll, cancelSubscription, getOverview, getHistory };
