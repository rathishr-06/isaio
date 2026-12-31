const mongoose = require("mongoose");
const { belongsToBusiness } = require("../utils/tenant");

// One stretch of time a member's plan covers. Not to be confused with Membership, which is
// a login's access to a business.
const subscriptionSchema = new mongoose.Schema(
  {
    // null once the member is deleted. Their name is never copied here.
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", default: null },
    plan: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    planName: { type: String, required: true },
    // Plans in the same category follow each other. Others, such as personal training, run alongside.
    category: { type: String, required: true },
    startsOn: { type: String, required: true }, // calendar days, both included
    endsOn: { type: String, required: true },
    // The sale that paid for it. null when it was paid before the business used this app
    sale: { type: mongoose.Schema.Types.ObjectId, ref: "Sale", default: null },
    requestId: { type: String }, // only without a sale, so a second click can't add it twice
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true },
);

subscriptionSchema.plugin(belongsToBusiness);
subscriptionSchema.index({ business: 1, customer: 1, endsOn: -1 });
subscriptionSchema.index({ business: 1, sale: 1 });
subscriptionSchema.index({ business: 1, requestId: 1 }, { unique: true, partialFilterExpression: { requestId: { $exists: true } } });

module.exports = mongoose.model("Subscription", subscriptionSchema);
