const mongoose = require("mongoose");
const { belongsToBusiness } = require("../utils/tenant");

// What the owner decided about one recommendation, and what came of it.
const decisionSchema = new mongoose.Schema(
  {
    key: { type: String, required: true }, // the same problem always has the same key
    type: { type: String, required: true },
    severity: { type: String, enum: ["critical", "high", "medium", "low"], required: true },
    // Copied, so the history still reads correctly after the figures change
    title: { type: String, required: true },
    why: { type: String, required: true },
    action: {
      kind: { type: String, enum: ["setPrice", "addStock", "deleteExpense"] },
      target: mongoose.Schema.Types.ObjectId,
      name: String,
      from: Number, // the price or amount when it was approved
      suggested: Number,
      value: Number, // what the owner approved
    },
    status: {
      type: String,
      enum: ["approved", "waiting", "executed", "done", "failed", "rejected", "resolved", "cancelled"],
      required: true,
    },
    open: { type: Boolean, default: false }, // approved, but not carried out yet
    result: { type: String, default: "" },
    // These recommendations stay away until this time.
    covers: { type: [String], default: [] },
    hideUntil: { type: Date, default: null },
  },
  { timestamps: true },
);

decisionSchema.plugin(belongsToBusiness);
// Two clicks at the same moment can't approve the same thing twice.
decisionSchema.index({ business: 1, key: 1 }, { unique: true, partialFilterExpression: { open: true } });
decisionSchema.index({ business: 1, updatedAt: -1 });

module.exports = mongoose.model("Decision", decisionSchema);
