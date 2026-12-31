const mongoose = require("mongoose");
const { belongsToBusiness } = require("../utils/tenant");

const employeeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    role: { type: String, required: true, trim: true, maxlength: 60 },
    department: { type: String, default: "", trim: true, maxlength: 60 },
    phone: { type: String, default: "", maxlength: 20 },
    salary: { type: Number, default: null, min: 0 }, // per month, null when not entered
    joinedOn: { type: String, default: "" }, // calendar day, such as "2026-12-30"
    // Someone who leaves is kept, so the sales they made still show their name.
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

employeeSchema.plugin(belongsToBusiness);

module.exports = mongoose.model("Employee", employeeSchema);
