const mongoose = require("mongoose");
const { DEMO_BUSINESSES } = require("../../scripts/demoBusinesses");
const { createAllDemos, LOGINS } = require("../../scripts/demoData");
const Business = require("../models/Business");
const User = require("../models/User");
const { checkPassword } = require("../utils/password");
const { dayKey } = require("../utils/shopTime");

// Keeps the demo businesses ready on the live site.

// The demo logins are made again with the demo, so their date says when that was.
async function isUpToDate(password, now) {
  const owner = await User.findOne({ login: LOGINS[0].login }).select("+passwordHash");
  if (!owner || dayKey(owner.createdAt) !== dayKey(now)) return false;
  const demos = await Business.countDocuments({ demo: true });
  if (demos < DEMO_BUSINESSES.length + 1) return false;
  return checkPassword(password, owner.passwordHash);
}

// Creates the demo businesses, or brings their dates up to today. Does nothing without a password.
async function refreshDemo(password, now = new Date()) {
  if (!password) return false;
  if (await isUpToDate(password, now)) return false;

  // In a new database, the collections and indexes must be ready first.
  for (const name of mongoose.modelNames()) await mongoose.model(name).init();

  const { count } = await createAllDemos(now, { password, allowFirst: true });
  console.log(`${count} demo businesses are ready`);
  return true;
}

module.exports = { refreshDemo };
