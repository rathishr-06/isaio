const mongoose = require("mongoose");
const { belongsToBusiness } = require("../utils/tenant");

// What a table is having, until it is billed. Prices are not kept here: the menu's present price is
// shown while the order is open, and the sale keeps the price that was paid.
const tableOrderSchema = new mongoose.Schema(
  {
    number: { type: Number, required: true }, // 1, 2, 3… in each business
    table: { type: mongoose.Schema.Types.ObjectId, ref: "DiningTable", default: null }, // null for takeaway
    tableName: { type: String, default: "" }, // kept, so past orders still show it once a table is removed
    items: [
      {
        _id: false,
        product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
        name: { type: String, required: true },
        quantity: { type: Number, required: true, min: 1 },
      },
    ],
    // Items taken off after they were ordered, so the owner can see it
    removed: [{ _id: false, name: String, quantity: Number, by: String, at: Date }],
    status: { type: String, enum: ["open", "billed", "cancelled"], default: "open" },
    sale: { type: mongoose.Schema.Types.ObjectId, ref: "Sale", default: null },
    openedBy: { type: String, default: "" },
    closedBy: { type: String, default: "" },
    closedAt: { type: Date, default: null },
    requestId: { type: String, required: true },
  },
  { timestamps: true, optimisticConcurrency: true },
);

tableOrderSchema.plugin(belongsToBusiness);
tableOrderSchema.index({ business: 1, number: 1 }, { unique: true });
tableOrderSchema.index({ business: 1, requestId: 1 }, { unique: true });
tableOrderSchema.index({ business: 1, status: 1, closedAt: -1 });
// One open order for each table. Takeaway has no table, so there can be many.
tableOrderSchema.index({ business: 1, table: 1 }, { unique: true, partialFilterExpression: { status: "open", table: { $type: "objectId" } } });

module.exports = mongoose.model("TableOrder", tableOrderSchema);
