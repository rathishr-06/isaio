const mongoose = require("mongoose");
const { TYPE_NAMES } = require("../config/businessTypes");

// Every other record belongs to one business.
const businessSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    type: { type: String, enum: TYPE_NAMES, required: true },
    // Modules the owner switched on or off, such as { inventory: true }. Others follow the type.
    moduleChoices: { type: mongoose.Schema.Types.Mixed, default: {} },
    // All figures are worked out in rupees and Indian time, so these have one value for now.
    currency: { type: String, enum: ["INR"], default: "INR" },
    timezone: { type: String, enum: ["Asia/Kolkata"], default: "Asia/Kolkata" },
    status: { type: String, enum: ["active", "closed"], default: "active" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    // Only a business marked here can be refilled by scripts/demoData.js.
    demo: { type: Boolean, default: false },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Business", businessSchema);
module.exports.BUSINESS_TYPES = TYPE_NAMES;
