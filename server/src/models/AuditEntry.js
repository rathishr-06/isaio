const mongoose = require("mongoose");
const { belongsToBusiness } = require("../utils/tenant");

// One line for every step of a decision. Lines are added and never changed.
const auditEntrySchema = new mongoose.Schema(
  {
    decision: { type: mongoose.Schema.Types.ObjectId, ref: "Decision", required: true, index: true },
    event: {
      type: String,
      enum: ["approved", "rejected", "resolved", "cancelled", "executed", "verified", "failed"],
      required: true,
    },
    detail: { type: String, default: "", maxlength: 500 },
    // null when the app itself did the step
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    userName: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

const refuse = () => {
  throw new Error("Audit history can't be changed");
};
auditEntrySchema.pre(
  ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "findOneAndReplace", "deleteOne", "deleteMany", "findOneAndDelete"],
  refuse,
);
auditEntrySchema.pre("save", function () {
  if (!this.isNew) refuse();
});

auditEntrySchema.plugin(belongsToBusiness);

module.exports = mongoose.model("AuditEntry", auditEntrySchema);
