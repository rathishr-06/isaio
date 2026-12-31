const mongoose = require("mongoose");
const Business = require("../models/Business");
const Membership = require("../models/Membership");
const { TYPE_NAMES } = require("../config/businessTypes");
const { AuthError, validName } = require("../utils/authRules");

const MAX_BUSINESSES = 20;
const BUSINESS_RECORDS = ["products", "sales", "stockmovements", "expenses", "employees"];

// Logins made before one person could have several businesses kept their business on the login itself.
// This gives each of them a membership. It adds records only, and is safe to run every time.
async function addMissingMemberships() {
  const old = await mongoose.connection
    .collection("users")
    .find({ business: { $exists: true }, role: { $exists: true } })
    .project({ business: 1, role: 1, employee: 1, active: 1 })
    .toArray();
  for (const { _id, business, role, employee = null, active = true } of old) {
    await Membership.updateOne({ user: _id, business }, { $setOnInsert: { role, employee, active } }, { upsert: true });
  }
}

// Every business this person may open now, and whether they were ever let into one
async function loadAccess(userId) {
  const memberships = await Membership.find({ user: userId }).sort({ createdAt: 1, _id: 1 }).populate("business").lean();

  const open = [];
  for (const { active, business, role, employee, customer } of memberships) {
    if (active && business && business.status !== "closed") {
      open.push({ business, role, employee, customer });
    }
  }

  return {
    open,
    shutOut: memberships.length > 0 && open.length === 0,
    // Someone let in as staff or a manager can't start businesses of their own with that login:
    // their employer can reset its password, and would get into those too.
    canAdd: memberships.every((membership) => membership.role === "owner"),
  };
}

// Records saved before logins existed have no business. The first business takes them over.
async function claimOldRecords(businessId, session) {
  for (const name of BUSINESS_RECORDS) {
    const collection = mongoose.connection.collection(name);
    await collection.updateMany({ business: { $exists: false } }, { $set: { business: businessId } }, { session });
  }
}

// Call inside a transaction.
async function startBusiness(userId, { name, type }, session) {
  const isFirst = !(await Membership.exists({}).session(session));

  let business = null;
  if (isFirst) business = await Business.findOne().sort({ createdAt: 1 }).session(session);
  if (!business) business = new Business({ createdBy: userId });
  business.set({ name, type });
  await business.save({ session });

  if (isFirst) await claimOldRecords(business._id, session);
  await Membership.create([{ user: userId, business: business._id, role: "owner" }], { session });
  return business;
}

function validBusiness(body) {
  const name = validName(body?.name, "Enter a business name of up to 80 characters");
  if (!TYPE_NAMES.includes(body?.type)) throw new AuthError(400, "Choose a business type");
  return { name, type: body.type };
}

async function addBusiness(userId, body) {
  const details = validBusiness(body);
  const { canAdd, open } = await loadAccess(userId);
  if (!canAdd) throw new AuthError(403, "This login belongs to your workplace. Create your own account to add a business");
  if (open.length >= MAX_BUSINESSES) throw new AuthError(400, `One account can have up to ${MAX_BUSINESSES} businesses`);
  return mongoose.connection.transaction((session) => startBusiness(userId, details, session));
}

module.exports = { addMissingMemberships, loadAccess, startBusiness, addBusiness, validBusiness };
