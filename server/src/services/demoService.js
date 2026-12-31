const mongoose = require("mongoose");
const { createDemo, LOGINS } = require("../../scripts/demoData");
const User = require("../models/User");
const { checkPassword } = require("../utils/password");
const { dayKey } = require("../utils/shopTime");

// Keeps the demo business ready on the live site.

// The demo logins are made again with the demo, so their date says when that was.
async function isUpToDate(password, now) {
  const owner = await User.findOne({ login: LOGINS[0].login }).select("+passwordHash");
  if (!owner || dayKey(owner.createdAt) !== dayKey(now)) return false;
  return checkPassword(password, owner.passwordHash);
}

// Creates the demo business, or brings its dates up to today. Does nothing without a password.
async function refreshDemo(password, now = new Date()) {
  if (!password) return false;
  if (await isUpToDate(password, now)) return false;

  // In a new database, the collections and indexes must be ready first.
  for (const name of mongoose.modelNames()) await mongoose.model(name).init();

  const { business } = await createDemo(now, { password, allowFirst: true });
  console.log(`${business.name} is ready`);
  return true;
}

module.exports = { refreshDemo };
