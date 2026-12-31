const mongoose = require("mongoose");
const { belongsToBusiness } = require("../utils/tenant");

const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    // A service has no stock, for example a membership or a consultation
    type: {
      type: String,
      enum: ["product", "service"],
      default: "product",
    },
    // Only for a membership plan: how long one payment covers
    duration: {
      type: new mongoose.Schema({ count: { type: Number, min: 1 }, unit: { type: String, enum: ["month", "day"] } }, { _id: false }),
      default: undefined,
    },
    category: {
      type: String,
      required: true,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    // What one unit costs the business. null means not entered yet
    costPrice: {
      type: Number,
      min: 0,
      default: null,
    },
    quantity: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    lowStockThreshold: {
      type: Number,
      min: 0,
      default: 10,
    },
  },
  { timestamps: true },
);

productSchema.plugin(belongsToBusiness);

module.exports = mongoose.model("Product", productSchema);
