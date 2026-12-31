const crypto = require("node:crypto");
const mongoose = require("mongoose");
const Session = require("../models/Session");
const User = require("../models/User");
const { loadAccess, startBusiness, validBusiness } = require("./membershipService");
const { AuthError, validName, cleanLogin, validLogin, validPassword } = require("../utils/authRules");
const { checkNotLocked, countAttempt, clearAttempts } = require("../utils/loginAttempts");
const { hashPassword, checkPassword } = require("../utils/password");

// Creating an account, signing in and changing a password.
// sessionService keeps people signed in, and teamService handles logins the owner adds.

const WRONG_DETAILS = "That sign-in ID or password isn't right";
const SWITCHED_OFF = "This login is switched off. Ask the business owner to turn it on";

// Compared when the login doesn't exist, so that takes just as long
// and nobody can tell which logins are real.
const placeholderHash = hashPassword(crypto.randomUUID());

async function isCorrectPassword(login, password, passwordHash) {
  checkNotLocked(login);
  // Counted before checking, so many tries at once can't slip past the limit.
  countAttempt(login);

  const matches = await checkPassword(password, passwordHash || (await placeholderHash));
  if (!matches || !passwordHash) return false;

  clearAttempts(login);
  return true;
}

async function hasUsers() {
  const user = await User.exists({});
  return user !== null;
}

// The business can be added in the same step, or afterwards on the selection page.
async function signUp(body) {
  const { businessName, businessType } = body || {};
  const name = validName(body?.name, "Enter your name");
  const login = validLogin(body?.login);

  let details = null;
  if (businessName !== undefined || businessType !== undefined) {
    details = validBusiness({ name: businessName, type: businessType });
  }
  const passwordHash = await hashPassword(validPassword(body?.password));

  try {
    // Both are saved, or neither is.
    return await mongoose.connection.transaction(async (session) => {
      const [user] = await User.create([{ name, login, passwordHash, lastSignInAt: new Date() }], { session });
      const business = details ? await startBusiness(user._id, details, session) : null;
      return { user, business };
    });
  } catch (error) {
    if (error.code === 11000) throw new AuthError(409, "Someone already signs in with that email or number");
    throw error;
  }
}

async function signIn(body) {
  const login = cleanLogin(body?.login);
  const password = body?.password;
  if (!login || typeof password !== "string" || password.length > 128) {
    throw new AuthError(401, WRONG_DETAILS);
  }

  const user = await User.findOne({ login }).select("+passwordHash");
  const correct = await isCorrectPassword(login, password, user?.passwordHash);
  if (!correct) throw new AuthError(401, WRONG_DETAILS);

  // Only said after the right password, so it tells a stranger nothing.
  const { shutOut } = await loadAccess(user._id);
  if (shutOut) throw new AuthError(403, SWITCHED_OFF);

  user.lastSignInAt = new Date();
  await user.save();
  return { user };
}

async function changePassword(userId, body) {
  const newPassword = validPassword(body?.newPassword);
  const currentPassword = typeof body?.currentPassword === "string" ? body.currentPassword.slice(0, 200) : "";

  const user = await User.findById(userId).select("+passwordHash");
  const correct = await isCorrectPassword(user.login, currentPassword, user.passwordHash);
  if (!correct) throw new AuthError(400, "Your current password isn't right");
  if (newPassword === currentPassword) {
    throw new AuthError(400, "Choose a password that is different from the current one");
  }

  user.passwordHash = await hashPassword(newPassword);
  user.mustChangePassword = false;
  await user.save();
  await Session.deleteMany({ user: user._id }); // signs out every device
  return user;
}

module.exports = { hasUsers, signUp, signIn, changePassword };
