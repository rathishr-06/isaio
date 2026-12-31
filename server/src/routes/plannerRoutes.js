const express = require("express");
const { getSimulation } = require("../services/brainService");
const { COVER_DAYS, DEFAULT_COVER, getPlanner, getWhatIf } = require("../services/plannerService");

const router = express.Router();

// Today's plan, the stock forecast and the items a price can be tried on
router.get("/", async (req, res) => {
  const cover = req.query.cover === undefined ? DEFAULT_COVER : Number(req.query.cover);
  if (!COVER_DAYS.includes(cover)) {
    return res.status(400).json({ success: false, message: `Choose ${COVER_DAYS.join(", ")} days` });
  }
  res.json({ success: true, data: await getPlanner(cover) });
});

// Tries a price without changing anything
router.get("/what-if", async (req, res) => {
  const price = Number(req.query.price);
  const change = Number(req.query.change || 0);
  if (!req.query.price || !Number.isFinite(price) || price < 0 || price > 1e9) {
    return res.status(400).json({ success: false, message: "Enter a price of zero or more" });
  }
  if (!Number.isFinite(change) || change < -100 || change > 200) {
    return res.status(400).json({ success: false, message: "Choose a sales change between -100% and 200%" });
  }
  const result = await getWhatIf(req.query.product, Math.round(price * 100) / 100, change);
  if (!result) return res.status(404).json({ success: false, message: "Product not found" });
  res.json({ success: true, data: result });
});

// The whole business with different prices, sales or expenses. Each change is a percentage.
router.get("/simulate", async (req, res) => {
  const changes = {};
  for (const name of ["price", "volume", "expense"]) {
    changes[name] = Number(req.query[name] || 0);
    if (!Number.isFinite(changes[name]) || changes[name] < -100 || changes[name] > 200) {
      return res.status(400).json({ success: false, message: "Choose changes between -100% and 200%" });
    }
  }
  res.json({ success: true, data: await getSimulation(changes) });
});

module.exports = router;
