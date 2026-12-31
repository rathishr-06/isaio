const express = require("express");
const { allow } = require("../middleware/auth");
const orders = require("../services/orderService");
const { SaleError } = require("../services/salesService");

const router = express.Router();
const managers = allow("owner", "manager");

const handle = (failure, action, status = 200) => async (req, res) => {
  try {
    res.status(status).json({ success: true, data: await action(req) });
  } catch (error) {
    if (error instanceof orders.OrderError || error instanceof SaleError) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    console.error(failure, error.message);
    res.status(500).json({ success: false, message: failure });
  }
};

router.get("/", handle("Could not load the orders", (req) => orders.getOverview(req.auth.business, req.auth.user)));
router.post("/", handle("Could not open the order", (req) => orders.openOrder(req.body, req.auth.user), 201));
router.post("/tables", managers, handle("Could not add the table", (req) => orders.addTables(req.body), 201));
router.delete("/tables/:id", managers, handle("Could not remove the table", (req) => orders.removeTable(req.params.id)));
router.post("/:id/items", handle("Could not change the order", (req) => orders.changeItem(req.params.id, req.body, req.auth.user)));
router.post("/:id/move", handle("Could not move the order", (req) => orders.moveOrder(req.params.id, req.body?.tableId)));
router.post("/:id/cancel", handle("Could not cancel the order", (req) => orders.cancelOrder(req.params.id, req.auth.user)));
router.post("/:id/bill", handle("Could not save the bill. No stock was changed", (req) => orders.billOrder(req.params.id, req.body, req.auth.user, req.auth.business)));

module.exports = router;
