const Product = require("../models/Product");
const { getSalesOverview, summarise } = require("./salesReportService");
const { getExpenseOverview, summariseExpenses } = require("./expenseService");
const { buildProfit } = require("./profitService");

const DEFAULT_THRESHOLD = 10;
const LIST_LIMIT = 10;

// Every business figure is calculated here, by MongoDB. The dashboard and the
// AI assistant both read this result, so they can never disagree.
async function getBusinessMetrics() {
  const [[result], services, sales, expenses, monthSales, monthExpenses] = await Promise.all([
    getStockFigures(),
    Product.countDocuments({ type: "service" }),
    getSalesOverview(),
    getExpenseOverview(),
    summarise("month"),
    summariseExpenses("month"),
  ]);

  return {
    generatedAt: new Date().toISOString(),
    currency: "INR",
    // Stock figures cover products only; services have no stock.
    totals: {
      ...(result.totals[0] || { products: 0, units: 0, stockValue: 0, healthy: 0, low: 0, out: 0 }),
      services,
    },
    categories: result.categories,
    attention: result.attention,
    topByStockValue: result.topByStockValue,
    sales,
    expenses,
    profit: buildProfit(monthSales, monthExpenses),
  };
}

function getStockFigures() {
  return Product.aggregate([
    { $match: { type: { $ne: "service" } } },
    {
      $project: {
        name: 1,
        category: 1,
        price: 1,
        quantity: 1,
        threshold: { $ifNull: ["$lowStockThreshold", DEFAULT_THRESHOLD] },
        value: { $multiply: ["$price", "$quantity"] },
      },
    },
    {
      $set: {
        status: {
          $switch: {
            branches: [
              { case: { $lte: ["$quantity", 0] }, then: "out" },
              { case: { $lte: ["$quantity", "$threshold"] }, then: "low" },
            ],
            default: "healthy",
          },
        },
      },
    },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              products: { $sum: 1 },
              units: { $sum: "$quantity" },
              stockValue: { $sum: "$value" },
              healthy: { $sum: { $cond: [{ $eq: ["$status", "healthy"] }, 1, 0] } },
              low: { $sum: { $cond: [{ $eq: ["$status", "low"] }, 1, 0] } },
              out: { $sum: { $cond: [{ $eq: ["$status", "out"] }, 1, 0] } },
            },
          },
          { $project: { _id: 0 } },
        ],
        categories: [
          {
            $group: {
              _id: "$category",
              products: { $sum: 1 },
              units: { $sum: "$quantity" },
              stockValue: { $sum: "$value" },
            },
          },
          { $sort: { stockValue: -1, _id: 1 } },
          { $project: { _id: 0, category: "$_id", products: 1, units: 1, stockValue: 1 } },
        ],
        attention: [
          { $match: { status: { $ne: "healthy" } } },
          { $set: { shortfall: { $subtract: ["$threshold", "$quantity"] } } },
          { $sort: { quantity: 1, name: 1 } },
          { $limit: LIST_LIMIT },
          { $project: { value: 0, price: 0 } },
        ],
        topByStockValue: [
          { $sort: { value: -1, name: 1 } },
          { $limit: LIST_LIMIT },
          { $project: { _id: 0, name: 1, category: 1, quantity: 1, price: 1, stockValue: "$value" } },
        ],
      },
    },
  ]);
}

module.exports = { getBusinessMetrics };
