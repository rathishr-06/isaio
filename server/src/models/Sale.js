const mongoose = require("mongoose");
const { belongsToBusiness } = require("../utils/tenant");

// Name, category, price and cost are copied, so old sales stay correct when a product changes.
const saleItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    name: { type: String, required: true },
    category: { type: String, required: true },
    type: { type: String, enum: ["product", "service"], default: "product" },
    unitCost: { type: Number, default: null, min: 0 },
    unitPrice: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
    subtotal: { type: Number, required: true, min: 0 },
    // The days a membership plan covers, shown on the sale
    startsOn: { type: String },
    endsOn: { type: String },
  },
  { _id: false },
);

const saleSchema = new mongoose.Schema(
  {
    // Sent by the browser, so retrying the same sale can never record it twice.
    requestId: { type: String, required: true, unique: true },
    items: { type: [saleItemSchema], required: true },
    units: { type: Number, required: true },
    total: { type: Number, required: true },
    // Who made the sale. The name is copied, like the item details. null when not recorded.
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", default: null },
    employeeName: { type: String, default: "" },
    // Who bought it. null when no name was given
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", default: null },
    // The login that recorded it
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    soldAt: { type: Date, default: Date.now, index: true },
    // A cancelled sale is kept for the record but left out of every total.
    cancelledAt: { type: Date, default: null },
    cancelReason: { type: String, default: "", maxlength: 200 },
  },
  { timestamps: true },
);

saleSchema.plugin(belongsToBusiness);
saleSchema.index({ business: 1, customer: 1 });

module.exports = mongoose.model("Sale", saleSchema);
