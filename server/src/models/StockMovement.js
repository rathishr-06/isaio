const mongoose = require("mongoose");
const { belongsToBusiness } = require("../utils/tenant");

// One record for every change to a product's stock. Records are never edited.
const stockMovementSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    productName: { type: String, required: true },
    type: { type: String, enum: ["opening", "add", "reduce", "sale", "cancel"], required: true },
    previousQuantity: { type: Number, required: true },
    change: { type: Number, required: true },
    newQuantity: { type: Number, required: true, min: 0 },
    reason: { type: String, default: "", maxlength: 200 },
    // The approved order that brought it in
    decision: { type: mongoose.Schema.Types.ObjectId, ref: "Decision" },
    purchaseOrder: { type: mongoose.Schema.Types.ObjectId, ref: "PurchaseOrder" },
    sale: { type: mongoose.Schema.Types.ObjectId, ref: "Sale" },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

stockMovementSchema.index({ createdAt: -1 });

stockMovementSchema.plugin(belongsToBusiness);

module.exports = mongoose.model("StockMovement", stockMovementSchema);
