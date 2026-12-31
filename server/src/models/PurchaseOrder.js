const mongoose = require("mongoose");
const { belongsToBusiness } = require("../utils/tenant");

const itemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    name: { type: String, required: true }, // copied, so the order still reads correctly later
    ordered: { type: Number, required: true, min: 1 },
    received: { type: Number, default: 0, min: 0 },
    unitCost: { type: Number, default: null, min: 0 }, // null until the price is known
  },
  { _id: false },
);

// Goods asked for from a supplier. Stock changes only when the order is received.
const purchaseOrderSchema = new mongoose.Schema(
  {
    number: { type: Number, required: true }, // 1, 2, 3… in each business
    // Sent by the browser, so retrying can never place the same order twice.
    requestId: { type: String, required: true },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier", required: true },
    supplierName: { type: String, required: true },
    items: { type: [itemSchema], required: true },
    status: { type: String, enum: ["waiting", "received", "cancelled"], default: "waiting" },
    expectedOn: { type: String, default: "" }, // calendar day, such as "2026-12-30"
    // What was ordered, or what arrived once received. null while a price is missing
    total: { type: Number, default: null },
    expense: { type: mongoose.Schema.Types.ObjectId, ref: "Expense", default: null },
    closedAt: { type: Date, default: null }, // when it was received or cancelled
    orderedBy: { type: String, default: "" },
    closedBy: { type: String, default: "" },
  },
  { timestamps: true },
);

purchaseOrderSchema.plugin(belongsToBusiness);
purchaseOrderSchema.index({ business: 1, number: 1 }, { unique: true });
purchaseOrderSchema.index({ business: 1, requestId: 1 }, { unique: true });
purchaseOrderSchema.index({ business: 1, status: 1, closedAt: -1 });

module.exports = mongoose.model("PurchaseOrder", purchaseOrderSchema);
