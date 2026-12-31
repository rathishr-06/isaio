const mongoose = require("mongoose");

const ROLES = ["owner", "manager", "staff", "customer"];

// Lets one person into one business. The same person can have a different role in each.
const membershipSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    business: { type: mongoose.Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    role: { type: String, enum: ROLES, required: true },
    // Links the login to an employee, so the sales they record count as theirs
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", default: null },
    // Links the login to a customer, so they see their own records and nobody else's
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", default: null },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

membershipSchema.index({ user: 1, business: 1 }, { unique: true });
// One login for each customer
membershipSchema.index(
  { business: 1, customer: 1 },
  { unique: true, partialFilterExpression: { customer: { $type: "objectId" } } },
);

module.exports = mongoose.model("Membership", membershipSchema);
