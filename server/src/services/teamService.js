const mongoose = require("mongoose");
const Employee = require("../models/Employee");
const Membership = require("../models/Membership");
const Session = require("../models/Session");
const User = require("../models/User");
const { AuthError, validName, validLogin, validRole } = require("../utils/authRules");
const { clearAttempts } = require("../utils/loginAttempts");
const { hashPassword, starterPassword } = require("../utils/password");
const { runAsBusiness } = require("../utils/tenant");

// Logins that an owner gives to managers, staff and customers.
// User is the person. Membership says which business they may open, and with which role.

// A login as one business sees it
function describeLogin(user, membership) {
  return {
    _id: user._id,
    name: user.name,
    login: user.login,
    lastSignInAt: user.lastSignInAt,
    role: membership.role,
    employee: membership.employee,
    active: membership.active,
  };
}

async function listLogins(businessId) {
  const memberships = await Membership.find({ business: businessId, role: { $ne: "customer" } })
    .sort({ createdAt: 1, _id: 1 })
    .populate("user")
    .lean();
  return memberships.map((membership) => describeLogin(membership.user, membership));
}

// True when this owner runs every business the person belongs to,
// so changing the password affects nobody else's business.
async function managesFully(ownerId, userId) {
  const memberships = await Membership.find({ user: userId }).lean();
  if (memberships.length === 0) return false;
  if (memberships.some((membership) => membership.role === "owner")) return false;

  const owned = await Membership.countDocuments({
    user: ownerId,
    role: "owner",
    active: true,
    business: { $in: memberships.map((membership) => membership.business) },
  });
  return owned === memberships.length;
}

// Creates a login. `access` holds the business, the role, and the employee or customer it is for.
// The starter password is returned once. It is null for someone who keeps their own password.
async function createLogin(person, access, ownerId) {
  const login = validLogin(person.login);

  // Someone who already belongs to another business of this owner keeps their password.
  const existing = await User.findOne({ login });
  if (existing && ownerId && (await managesFully(ownerId, existing._id))) {
    const alreadyHere = await Membership.exists({ user: existing._id, business: access.business });
    if (alreadyHere) throw new AuthError(409, "They already have a login here");

    const membership = await Membership.create({ ...access, user: existing._id });
    return { user: describeLogin(existing, membership), password: null };
  }

  const password = starterPassword();
  const passwordHash = await hashPassword(password);
  try {
    // Both are saved, or neither is.
    return await mongoose.connection.transaction(async (session) => {
      const [user] = await User.create([{ name: person.name, login, passwordHash, mustChangePassword: true }], { session });
      const [membership] = await Membership.create([{ ...access, user: user._id }], { session });
      return { user: describeLogin(user, membership), password };
    });
  } catch (error) {
    if (error.code === 11000) throw new AuthError(409, "Someone already signs in with that email or number");
    throw error;
  }
}

async function findEmployeeWithoutLogin(businessId, employeeId) {
  let employee = null;
  if (typeof employeeId === "string" && mongoose.isObjectIdOrHexString(employeeId)) {
    employee = await runAsBusiness(businessId, async () => await Employee.findOne({ _id: employeeId, active: true }));
  }
  if (!employee) throw new AuthError(400, "Choose someone who works here");

  const hasLogin = await Membership.exists({ business: businessId, employee: employee._id });
  if (hasLogin) throw new AuthError(409, `${employee.name} already has a login`);
  return employee;
}

// Adds a manager or staff login, for an employee or for someone who isn't in the employee list.
async function addLogin(businessId, body, ownerId) {
  const role = validRole(body?.role);
  const login = validLogin(body?.login);
  const employeeId = body.employeeId ?? null;

  let name;
  if (employeeId === null) {
    name = validName(body.name, "Enter their name");
  } else {
    const employee = await findEmployeeWithoutLogin(businessId, employeeId);
    name = employee.name;
  }
  return createLogin({ name, login }, { business: businessId, role, employee: employeeId }, ownerId);
}

// Only finds managers and staff. An owner can't lock themselves out this way,
// and a customer's login can never be turned into a staff login.
async function findTeamMember(businessId, userId) {
  if (!mongoose.isObjectIdOrHexString(userId)) throw new AuthError(404, "Login not found");
  const membership = await Membership.findOne({
    user: userId,
    business: businessId,
    role: { $in: ["manager", "staff"] },
  });
  if (!membership) throw new AuthError(404, "Login not found");
  return membership;
}

// Changes the role, or switches the login on or off, in this business only.
async function updateLogin(businessId, userId, body) {
  const membership = await findTeamMember(businessId, userId);

  if (body?.role !== undefined) membership.role = validRole(body.role);
  if (body?.active !== undefined) {
    if (typeof body.active !== "boolean") throw new AuthError(400, "Choose on or off");
    membership.active = body.active;
  }
  await membership.save();

  if (!membership.active) await Session.deleteMany({ user: userId, business: businessId });
  const user = await User.findById(userId);
  return describeLogin(user, membership);
}

// Sets a new starter password and signs the person out everywhere.
async function giveStarterPassword(user) {
  const password = starterPassword();
  user.passwordHash = await hashPassword(password);
  user.mustChangePassword = true;
  await user.save();

  await Session.deleteMany({ user: user._id });
  clearAttempts(user.login);
  return { user, password };
}

async function resetPassword(businessId, userId, ownerId) {
  const membership = await findTeamMember(businessId, userId);
  const allowed = await managesFully(ownerId, userId);
  if (!allowed) {
    throw new AuthError(403, "This person also works in someone else's business, so only they can change their password");
  }

  const account = await User.findById(userId).select("+passwordHash");
  const { user, password } = await giveStarterPassword(account);
  return { user: describeLogin(user, membership), password };
}

// Someone who leaves the business can no longer sign in to it.
async function switchOffEmployeeLogin(businessId, employeeId) {
  const membership = await Membership.findOneAndUpdate(
    { business: businessId, employee: employeeId, role: { $ne: "owner" }, active: true },
    { active: false },
  );
  if (!membership) return false;

  await Session.deleteMany({ user: membership.user, business: businessId });
  return true;
}

module.exports = {
  listLogins,
  addLogin,
  createLogin,
  managesFully,
  updateLogin,
  resetPassword,
  giveStarterPassword,
  switchOffEmployeeLogin,
};
