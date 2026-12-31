const mongoose = require("mongoose");
const Product = require("../models/Product");
const StockMovement = require("../models/StockMovement");

const MAX_REASON_LENGTH = 200;

function cleanReason(reason) {
  if (typeof reason !== "string") return "";
  return reason.trim().slice(0, MAX_REASON_LENGTH);
}

// The only place where the stock of an existing product goes up or down. `change` is negative
// to take units out. Call it inside a transaction, so the stock and its history record are
// saved together. Returns null if the product is missing, is a service, or has too little stock.
async function changeStock({ productId, change, type, reason, sale, decision, purchaseOrder }, session) {
  const filter = { _id: productId, type: { $ne: "service" } };
  // Matches only while enough stock is left, so two sales can't take the same units.
  if (change < 0) filter.quantity = { $gte: -change };

  const product = await Product.findOneAndUpdate(
    filter,
    { $inc: { quantity: change } },
    { session, returnDocument: "after" },
  );
  if (!product) return null;

  const movement = {
    product: product._id,
    productName: product.name,
    type,
    previousQuantity: product.quantity - change,
    change,
    newQuantity: product.quantity,
    reason: cleanReason(reason),
    // What caused the change, if anything
    sale,
    decision,
    purchaseOrder,
  };
  await StockMovement.create([movement], { session });
  return product;
}

// A change made by hand on the inventory page. `operation` is "add" or "reduce".
async function adjustStock(productId, operation, quantity, reason) {
  const change = operation === "add" ? quantity : -quantity;
  return mongoose.connection.transaction((session) =>
    changeStock({ productId, change, type: operation, reason }, session),
  );
}

async function listMovements(limit) {
  return StockMovement.find().sort({ createdAt: -1, _id: -1 }).limit(limit).lean();
}

module.exports = { changeStock, adjustStock, listMovements, cleanReason };
