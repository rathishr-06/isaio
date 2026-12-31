const express = require("express");
const { getBusinessMetrics } = require("../services/metricsService");
const { getDashboardFigures } = require("../services/dashboardService");

const router = express.Router();

const handle = (action) => async (req, res) => {
  try {
    res.json({ success: true, data: await action(req) });
  } catch (error) {
    console.error("Metrics failed:", error.message);
    res.status(500).json({ success: false, message: "Could not calculate business figures" });
  }
};

router.get("/", handle(() => getBusinessMetrics()));
router.get("/dashboard", handle((req) => getDashboardFigures(req.auth.business)));

module.exports = router;
