
const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();

const Product = require("../models/Product");
const { adjustStock, listMovements } = require("../services/stockService");

const HISTORY_LIMIT = 50;

// this section is used to protect summary 
router.get("/summary", async (req, res) => {
  try {
    const products = await Product.find({ type: { $ne: "service" } });

    const totalProducts = products.length;

    const lowStockProducts = products.filter(
      (product) => product.quantity <= product.lowStockThreshold
    );

    const outOfStockProducts = products.filter(
      (product) => product.quantity === 0
    );

    const totalUnits = products.reduce(
      (total, product) => total + product.quantity,
      0
    );

    res.json({
      success: true,
      data: {
        totalProducts,
        totalUnits,
        lowStockCount: lowStockProducts.length,
        outOfStockCount: outOfStockProducts.length,
        lowStockProducts,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Could not read or update stock",
    });
  }
});

// this section is used to add the product 
router.patch("/:id/stock", async (req, res) => {
  try {
    const { quantity, operation, reason } = req.body || {};

    if (!Number.isInteger(quantity) || quantity <= 0) {
      return res.status(400).json({
        success: false,
        message: "Quantity must be a positive whole number",
      });
    }

    if (!["add", "reduce"].includes(operation)) {
      return res.status(400).json({
        success: false,
        message: "Operation must be add or reduce",
      });
    }

    const notFound = () =>
      res.status(404).json({
        success: false,
        message: "Product not found",
      });

    if (!mongoose.isObjectIdOrHexString(req.params.id)) return notFound();

    // Stock and its history record are saved together
    const product = await adjustStock(req.params.id, operation, quantity, reason);

    if (!product) {
      const existing = await Product.findById(req.params.id).select("type");
      if (!existing) return notFound();
      if (existing.type === "service") {
        return res.status(400).json({ success: false, message: "Services don't have stock" });
      }
      return res.status(400).json({
        success: false,
        message: "Insufficient stock",
      });
    }

    res.json({
      success: true,
      message: "Stock updated successfully",
      data: product,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Could not read or update stock",
    });
  }
});

// Latest stock changes: opening stock, manual changes, sales and cancelled sales
router.get("/movements", async (req, res) => {
  try {
    res.json({ success: true, data: await listMovements(HISTORY_LIMIT) });
  } catch (error) {
    console.error("Loading stock history failed:", error.message);
    res.status(500).json({ success: false, message: "Could not load stock history" });
  }
});

module.exports = router;
