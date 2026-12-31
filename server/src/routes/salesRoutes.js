const express = require("express");
const { allow } = require("../middleware/auth");
const { hasModule, sellsPlans } = require("../config/businessTypes");
const { SaleError, createSale, cancelSale } = require("../services/salesService");
const { listSales, summarise, getSalesOverview } = require("../services/salesReportService");

const router = express.Router();
const HISTORY_LIMIT = 50;

function isStaff(req) {
  return req.auth.user.role === "staff";
}

// Staff never receive what the items cost the business.
function withoutCosts(sale) {
  const items = sale.items.map(({ unitCost, ...item }) => item);
  return { ...sale, items };
}

function sendError(res, error, message) {
  if (error instanceof SaleError) {
    return res.status(error.status).json({ success: false, message: error.message });
  }
  console.error(message, error.message);
  res.status(500).json({ success: false, message });
}

// Staff see only their own sales. Owners and managers see everyone's.
router.get("/", async (req, res) => {
  try {
    if (isStaff(req)) {
      const sales = await listSales(HISTORY_LIMIT, req.auth.user);
      return res.json({ success: true, data: sales.map(withoutCosts) });
    }
    const sales = await listSales(HISTORY_LIMIT);
    res.json({ success: true, data: sales });
  } catch (error) {
    sendError(res, error, "Could not load sales");
  }
});

router.get("/summary", async (req, res) => {
  try {
    if (!isStaff(req)) {
      const overview = await getSalesOverview();
      return res.json({ success: true, data: overview });
    }

    const now = new Date();
    const today = await summarise("today", now, req.auth.user);
    const month = await summarise("month", now, req.auth.user);
    res.json({
      success: true,
      data: {
        today: { revenue: today.revenue, sales: today.sales, units: today.units },
        month: { revenue: month.revenue, sales: month.sales, units: month.units },
      },
    });
  } catch (error) {
    sendError(res, error, "Could not calculate sales");
  }
});

router.post("/", async (req, res) => {
  const { user, business } = req.auth;
  if (req.body?.customerId && !hasModule(business, "customers")) {
    return res.status(403).json({ success: false, message: "This module is switched off for your business" });
  }

  try {
    const saved = await createSale(req.body, user, { plans: sellsPlans(business) });
    const sale = saved.toObject();
    res.status(201).json({ success: true, data: isStaff(req) ? withoutCosts(sale) : sale });
  } catch (error) {
    sendError(res, error, "Could not save the sale. No stock was changed.");
  }
});

router.post("/:id/cancel", allow("owner", "manager"), async (req, res) => {
  try {
    const sale = await cancelSale(req.params.id, req.body?.reason);
    res.json({ success: true, data: sale });
  } catch (error) {
    sendError(res, error, "Could not cancel the sale. Nothing was changed.");
  }
});

module.exports = router;
