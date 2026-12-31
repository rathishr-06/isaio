const mongoose = require("mongoose");
const { belongsToBusiness } = require("../utils/tenant");

const supplierSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    phone: { type: String, default: "", maxlength: 20 },
    email: { type: String, default: "", maxlength: 120 },
  },
  { timestamps: true },
);

supplierSchema.plugin(belongsToBusiness);

module.exports = mongoose.model("Supplier", supplierSchema);
