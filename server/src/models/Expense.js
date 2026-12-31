const mongoose = require("mongoose");
const { belongsToBusiness } = require("../utils/tenant");

const EXPENSE_CATEGORIES = [
  "Rent",
  "Salaries",
  "Electricity",
  "Stock purchase",
  "Transport",
  "Maintenance",
  "Marketing",
  "Taxes and fees",
  "Other",
];

const expenseSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 100 },
    category: { type: String, enum: EXPENSE_CATEGORIES, required: true },
    amount: { type: Number, required: true, min: 0.01 },
    // A calendar day such as "2026-12-30". Text sorts correctly and has no timezone to go wrong.
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, index: true },
    description: { type: String, default: "", trim: true, maxlength: 500 },
  },
  { timestamps: true },
);

expenseSchema.plugin(belongsToBusiness);

module.exports = mongoose.model("Expense", expenseSchema);
module.exports.EXPENSE_CATEGORIES = EXPENSE_CATEGORIES;
