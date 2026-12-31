const express = require("express");
const router = express.Router();

const Product = require("../models/Product");
const mongoose = require("mongoose");
const { allow } = require("../middleware/auth");
const { ProductError, createProduct, updateProduct, deleteProduct, setCostPrice } = require("../services/productService");

const managers = allow("owner", "manager");

// 1 st api - its rectrive the all product 
router.get("/", async (req, res) => {
  try {
    // Staff see prices and stock, but not what the business pays.
    const products = await Product.find()
      .select(req.auth.user.role === "staff" ? "-costPrice" : "")
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: products,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Could not load products",
    });
  }
});

// Only these details can be set from a request
const FIELDS = ["name", "type", "category", "price", "costPrice", "quantity", "lowStockThreshold"];

function readFields(body) {
  const fields = {};
  for (const key of FIELDS) {
    if (body?.[key] !== undefined) fields[key] = body[key];
  }
  return fields;
}

// 2nd API its used to add the new product
router.post("/", managers, async (req, res) => {
  try {
    const product = await createProduct(readFields(req.body));

    res.status(201).json({
      success: true,
      data: product,
    });
  } catch (error) {
    const invalid = error.name === "ValidationError";
    if (!invalid) console.error("Adding a product failed:", error.message);
    res.status(invalid ? 400 : 500).json({
      success: false,
      message: invalid ? "Check the name, category, price and stock, then try again" : "Could not save the product",
    });
  }
});

// Set what one unit costs the business
router.patch("/:id/cost", managers, async (req, res) => {
  const { costPrice } = req.body || {};
  if (typeof costPrice !== "number" || !Number.isFinite(costPrice) || costPrice < 0) {
    return res.status(400).json({ success: false, message: "Enter a cost of zero or more" });
  }

  try {
    let product = null;
    if (mongoose.isObjectIdOrHexString(req.params.id)) {
      product = await setCostPrice(req.params.id, Math.round(costPrice * 100) / 100);
    }
    if (!product) return res.status(404).json({ success: false, message: "Product not found" });
    res.json({ success: true, data: product });
  } catch (error) {
    console.error("Setting cost failed:", error.message);
    res.status(500).json({ success: false, message: "Could not save the cost" });
  }
});

// Change the selling price. Past sales keep the price they were sold at.
router.patch("/:id/price", managers, async (req, res) => {
  const { price } = req.body || {};
  if (typeof price !== "number" || !Number.isFinite(price) || price < 0 || price > 1e9) {
    return res.status(400).json({ success: false, message: "Enter a price of zero or more" });
  }

  try {
    let product = null;
    if (mongoose.isObjectIdOrHexString(req.params.id)) {
      product = await Product.findByIdAndUpdate(
        req.params.id,
        { price: Math.round(price * 100) / 100 },
        { returnDocument: "after", runValidators: true },
      );
    }
    if (!product) return res.status(404).json({ success: false, message: "Product not found" });
    res.json({ success: true, data: product });
  } catch (error) {
    console.error("Changing price failed:", error.message);
    res.status(500).json({ success: false, message: "Could not save the price" });
  }
});

function sendError(res, error, message) {
  if (error instanceof ProductError) {
    return res.status(error.status).json({ success: false, message: error.message });
  }
  console.error(message, error.message);
  res.status(500).json({ success: false, message });
}

// Edit an item's details. Stock is changed through the inventory routes.
router.put("/:id", managers, async (req, res) => {
  try {
    const product = await updateProduct(req.params.id, req.body);
    res.json({ success: true, data: product });
  } catch (error) {
    sendError(res, error, "Could not save the changes");
  }
});

router.delete("/:id", managers, async (req, res) => {
  try {
    const product = await deleteProduct(req.params.id);
    res.json({ success: true, data: product });
  } catch (error) {
    sendError(res, error, "Could not delete the item");
  }
});

module.exports = router;
