const mongoose = require("mongoose");

// Someone who can sign in. What they may open is kept in Membership.
const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    // An email address, or a 10-digit mobile number
    login: { type: String, required: true, unique: true, maxlength: 120 },
    passwordHash: { type: String, required: true, select: false },
    mustChangePassword: { type: Boolean, default: false },
    lastSignInAt: { type: Date, default: null },
  },
  { timestamps: true },
);

module.exports = mongoose.model("User", userSchema);
