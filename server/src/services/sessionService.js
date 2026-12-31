const crypto = require("node:crypto");
const Session = require("../models/Session");
const User = require("../models/User");
const { loadAccess } = require("./membershipService");
const { AuthError } = require("../utils/authRules");

// Keeps people signed in. The browser holds a random token, and the database holds only its hash.

const HOUR_MS = 60 * 60 * 1000;
const SESSION_HOURS = 7 * 24;
const STAFF_SESSION_HOURS = 12; // staff often share a counter computer

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

// Opens `businessId` if given. Someone with only one workplace goes straight into it,
// and an owner chooses on the selection page.
async function startSession(user, businessId = null) {
  const { open, canAdd } = await loadAccess(user._id);
  let business = businessId;
  if (!business && open.length === 1 && !canAdd) {
    business = open[0].business._id;
  }

  const isStaff = open.some((access) => access.role === "staff");
  const lifetimeMs = (isStaff ? STAFF_SESSION_HOURS : SESSION_HOURS) * HOUR_MS;

  const token = crypto.randomBytes(32).toString("base64url");
  await Session.create({
    tokenHash: hashToken(token),
    user: user._id,
    business,
    expiresAt: new Date(Date.now() + lifetimeMs),
  });
  return { token, lifetimeMs };
}

// Finds who is signed in. Their access is read again on every request, so changes apply at once.
// `wantedId` is the business this browser tab asks for. Without an active membership there,
// no business is returned.
async function findSession(token, wantedId) {
  if (!token) return null;

  const session = await Session.findOne({
    tokenHash: hashToken(token),
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!session) return null;

  const user = await User.findById(session.user).lean();
  if (!user) return null;

  const { open, shutOut, canAdd } = await loadAccess(user._id);
  if (shutOut) return null;

  const businessId = String(wantedId || session.business);
  const current = open.find((access) => String(access.business._id) === businessId);

  // No business is open yet
  if (!current) {
    return {
      user: { ...user, role: null, employee: null, customer: null },
      business: null,
      businesses: open,
      canAdd,
    };
  }

  return {
    user: { ...user, role: current.role, employee: current.employee, customer: current.customer },
    business: current.business,
    businesses: open,
    canAdd,
  };
}

// Remembers the choice, so the next tab or visit opens the same business.
async function openBusiness(token, businessId) {
  if (typeof businessId !== "string") throw new AuthError(404, "Business not found");

  const found = await findSession(token, businessId);
  if (!found || !found.business) throw new AuthError(404, "Business not found");

  await Session.updateOne({ tokenHash: hashToken(token) }, { business: found.business._id });
  return found;
}

async function endSession(token) {
  if (token) await Session.deleteOne({ tokenHash: hashToken(token) });
}

module.exports = { startSession, findSession, openBusiness, endSession };
