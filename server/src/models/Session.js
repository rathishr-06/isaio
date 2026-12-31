const mongoose = require("mongoose");

const sessionSchema = new mongoose.Schema({
  // A hash of the browser's token. The token itself is never stored.
  tokenHash: { type: String, required: true, unique: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  // The business opened last. Null until one is chosen.
  business: { type: mongoose.Schema.Types.ObjectId, ref: "Business", default: null },
  // MongoDB deletes the session by itself after this time.
  expiresAt: { type: Date, required: true, expires: 0 },
});

module.exports = mongoose.model("Session", sessionSchema);
