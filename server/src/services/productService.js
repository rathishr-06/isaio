const mongoose = require("mongoose");
const Product = require("../models/Product");
const Sale = require("../models/Sale");
const StockMovement = require("../models/StockMovement");
const { roundMoney } = require("../utils/shopTime");

// Anything the business sells. A service, such as a gym membership or a consultation, has no stock.

const MAX_PRICE = 1e9;

class ProductError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---- Checking the details ----

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function isAmount(value) {
  return typeof value === "number" && value >= 0 && value <= MAX_PRICE;
}

// Returns the details to save, and the cost separately because it is saved in its own way.
// The cost is undefined when the request leaves it out.
function validateDetails(body, isService) {
  const { price, costPrice, lowStockThreshold } = body || {};
  const name = cleanText(body?.name);
  const category = cleanText(body?.category);

  if (!name || name.length > 100) throw new ProductError(400, "Enter a name of up to 100 characters");
  if (!category || category.length > 60) throw new ProductError(400, "Enter a category of up to 60 characters");
  if (!isAmount(price)) throw new ProductError(400, "Enter a price of zero or more");
  if (costPrice !== undefined && !isAmount(costPrice)) throw new ProductError(400, "Enter a cost of zero or more");

  const details = { name, category, price: roundMoney(price) };
  if (!isService) {
    if (!Number.isSafeInteger(lowStockThreshold) || lowStockThreshold < 0) {
      throw new ProductError(400, "The low-stock threshold must be a whole number of zero or more");
    }
    details.lowStockThreshold = lowStockThreshold;
  }
  return { details, costPrice: costPrice === undefined ? undefined : roundMoney(costPrice) };
}

// ---- Add, change and delete ----

async function createProduct(fields) {
  const values = { ...fields };
  if (values.type === "service") {
    values.quantity = 0;
    values.lowStockThreshold = 0;
    values.costPrice ??= 0; // most services have no purchase cost
  }

  return mongoose.connection.transaction(async (session) => {
    const [product] = await Product.create([values], { session });

    // A new product's starting stock is its first history record.
    if (product.quantity > 0) {
      const movement = {
        product: product._id,
        productName: product.name,
        type: "opening",
        previousQuantity: 0,
        change: product.quantity,
        newQuantity: product.quantity,
      };
      await StockMovement.create([movement], { session });
    }
    return product;
  });
}

// Stock is not changed here: that needs a history record, so it stays on the Inventory page.
// Past sales keep the name, category and price they were made with.
async function updateProduct(productId, body) {
  if (!mongoose.isObjectIdOrHexString(productId)) throw new ProductError(404, "Item not found");

  return mongoose.connection.transaction(async (session) => {
    const product = await Product.findById(productId).session(session);
    if (!product) throw new ProductError(404, "Item not found");

    const { details, costPrice } = validateDetails(body, product.type === "service");
    product.set(details);
    await product.save({ session });

    const costChanged = costPrice !== undefined && costPrice !== product.costPrice;
    return costChanged ? saveCost(productId, costPrice, session) : product;
  });
}

// Removes the item from the lists. Its sales and stock history stay, so past totals don't change.
async function deleteProduct(productId) {
  if (!mongoose.isObjectIdOrHexString(productId)) throw new ProductError(404, "Item not found");

  return mongoose.connection.transaction(async (session) => {
    const product = await Product.findOneAndDelete({ _id: productId }, { session });
    if (!product) throw new ProductError(404, "Item not found");

    // Without the item there is nowhere left to enter a missing cost, and profit would stay unknown for good.
    // The error also undoes the delete above.
    const soldWithoutCost = await Sale.exists({
      cancelledAt: null,
      items: { $elemMatch: { product: product._id, unitCost: null } },
    }).session(session);
    if (soldWithoutCost) {
      throw new ProductError(409, `Set the cost of ${product.name} first. Your profit needs it for past sales`);
    }

    if (product.quantity > 0) {
      const movement = {
        product: product._id,
        productName: product.name,
        type: "reduce",
        previousQuantity: product.quantity,
        change: -product.quantity,
        newQuantity: 0,
        reason: "Item deleted",
      };
      await StockMovement.create([movement], { session });
    }
    return product;
  });
}

// ---- Cost price ----

// Later sales use the new cost. Earlier sales keep the cost they were made with. Only those saved
// without any cost are filled in, so old profit figures never change without anyone noticing.
async function saveCost(productId, costPrice, session) {
  const product = await Product.findByIdAndUpdate(
    productId,
    { costPrice },
    { session, returnDocument: "after", runValidators: true },
  );
  if (!product) return null;

  await Sale.updateMany(
    { "items.product": product._id },
    { $set: { "items.$[item].unitCost": costPrice } },
    { session, arrayFilters: [{ "item.product": product._id, "item.unitCost": null }] },
  );
  return product;
}

async function setCostPrice(productId, costPrice) {
  return mongoose.connection.transaction((session) => saveCost(productId, costPrice, session));
}

module.exports = { ProductError, validateDetails, createProduct, updateProduct, deleteProduct, saveCost, setCostPrice };
