const express = require("express");
const plans = require("../services/planService");
const { ProductError } = require("../services/productService");
const { SaleError } = require("../services/salesService");

const router = express.Router();

const handle = (failure, action, status = 200) => async (req, res) => {
  try {
    res.status(status).json({ success: true, data: await action(req) });
  } catch (error) {
    if ([plans.PlanError, ProductError, SaleError].some((Known) => error instanceof Known)) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    console.error(failure, error.message);
    res.status(500).json({ success: false, message: failure });
  }
};

router.get("/", handle("Could not load the memberships", () => plans.getOverview()));
router.post("/", handle("Could not save the membership. No payment was recorded.", (req) => plans.enroll(req.body, req.auth.user), 201));
router.post("/plans", handle("Could not save the plan", (req) => plans.createPlan(req.body), 201));
router.put("/plans/:id", handle("Could not save the plan", (req) => plans.updatePlan(req.params.id, req.body)));
router.get("/member/:id", handle("Could not load the plans", (req) => plans.getHistory(req.params.id)));
router.post("/:id/cancel", handle("Could not cancel the plan", (req) => plans.cancelSubscription(req.params.id)));

module.exports = router;
