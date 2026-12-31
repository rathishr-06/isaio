const mongoose = require("mongoose");
const { belongsToBusiness } = require("../utils/tenant");

// Someone who buys here: a customer, a patient or a member, depending on the business.
// Contact details only. Health details don't belong in this record.
const customerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    phone: { type: String, default: "", maxlength: 20 },
    email: { type: String, default: "", maxlength: 120 },
  },
  { timestamps: true },
);

customerSchema.plugin(belongsToBusiness);
// One record per phone number in a business. Those without a number are not compared.
customerSchema.index({ business: 1, phone: 1 }, { unique: true, partialFilterExpression: { phone: { $gt: "" } } });

module.exports = mongoose.model("Customer", customerSchema);
