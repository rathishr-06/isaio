const express = require("express");
const { hasModule } = require("../config/businessTypes");
const { ReportError, REPORTS, getReport } = require("../services/reportService");

const router = express.Router();

router.get("/:kind", async (req, res) => {
  try {
    const { kind } = req.params;
    if (!Object.hasOwn(REPORTS, kind)) throw new ReportError(404, "There is no such report");
    const { module } = REPORTS[kind];
    if (module && !hasModule(req.auth.business, module)) throw new ReportError(403, "This module is switched off for your business");
    res.json({ success: true, data: await getReport(kind, req.query) });
  } catch (error) {
    if (error instanceof ReportError) return res.status(error.status).json({ success: false, message: error.message });
    console.error("Report failed:", error.message);
    res.status(500).json({ success: false, message: "Could not make the report" });
  }
});

module.exports = router;
