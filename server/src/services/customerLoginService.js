const Customer = require("../models/Customer");
const Membership = require("../models/Membership");
const Session = require("../models/Session");
const User = require("../models/User");
const team = require("./teamService");
const { AuthError } = require("../utils/authRules");

// Logins for customers. A customer only sees their own bills, plans and appointments.

async function findLogin(businessId, customerId) {
  const membership = await Membership.findOne({
    business: businessId,
    customer: customerId,
    role: "customer",
  });
  if (!membership) throw new AuthError(404, "This person doesn't have a login");
  return membership;
}

function describeLogin(user, membership) {
  return {
    name: user.name,
    login: user.login,
    active: membership.active,
    lastSignInAt: user.lastSignInAt,
  };
}

// Returns null when the customer has no login yet.
async function getCustomerLogin(businessId, customerId) {
  const membership = await Membership.findOne({ business: businessId, customer: customerId });
  if (!membership) return null;
  const user = await User.findById(membership.user);
  return describeLogin(user, membership);
}

async function addCustomerLogin(businessId, customerId, login, ownerId) {
  const customer = await Customer.findById(customerId);
  if (!customer) throw new AuthError(404, "This person is no longer in your list");

  const existing = await Membership.findOne({ business: businessId, customer: customerId });
  if (existing) throw new AuthError(409, `${customer.name} already has a login`);

  const access = { business: businessId, role: "customer", customer: customer._id };
  const { user, password } = await team.createLogin({ name: customer.name, login }, access, ownerId);
  return { ...describeLogin(user, user), starterPassword: password };
}

async function switchCustomerLogin(businessId, customerId, active) {
  if (typeof active !== "boolean") throw new AuthError(400, "Choose on or off");
  const membership = await findLogin(businessId, customerId);
  membership.active = active;
  await membership.save();
  if (!active) {
    await Session.deleteMany({ user: membership.user, business: businessId });
  }
  return getCustomerLogin(businessId, customerId);
}

async function resetCustomerPassword(businessId, customerId, ownerId) {
  const membership = await findLogin(businessId, customerId);
  const allowed = await team.managesFully(ownerId, membership.user);
  if (!allowed) {
    throw new AuthError(403, "This person also uses someone else's business, so only they can change their password");
  }
  const account = await User.findById(membership.user).select("+passwordHash");
  const { user, password } = await team.giveStarterPassword(account);
  return { ...describeLogin(user, membership), starterPassword: password };
}

// Called when a customer is deleted, inside the same transaction.
async function removeCustomerLogin(businessId, customerId, session) {
  const membership = await Membership.findOneAndDelete(
    { business: businessId, customer: customerId, role: "customer" },
    { session },
  );
  if (!membership) return;

  await Session.deleteMany({ user: membership.user, business: businessId }, { session });

  // Without any business left, the account has no use, so it goes too.
  const other = await Membership.findOne({ user: membership.user }).session(session);
  if (!other) {
    await Session.deleteMany({ user: membership.user }, { session });
    await User.deleteOne({ _id: membership.user }, { session });
  }
}

module.exports = {
  getCustomerLogin,
  addCustomerLogin,
  switchCustomerLogin,
  resetCustomerPassword,
  removeCustomerLogin,
};
