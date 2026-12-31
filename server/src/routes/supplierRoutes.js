const express = require("express");
const { hasModule } = require("../config/businessTypes");
const suppliers = require("../services/supplierService");

const router = express.Router();

const handle = (failure, action, status = 200) => async (req, res) => {
  try {
    res.status(status).json({ success: true, data: await action(req) });
  } catch (error) {
    if (error instanceof suppliers.SupplierError) return res.status(error.status).json({ success: false, message: error.message });
    console.error(failure, error.message);
    res.status(500).json({ success: false, message: failure });
  }
};

router.get("/orders", handle("Could not load the orders", () => suppliers.getOrders()));
router.post("/orders", handle("Could not save the order", (req) => suppliers.createOrder(req.body, req.auth.user), 201));
router.post("/orders/:id/receive", handle("Could not receive the order. Nothing was changed.", (req) => {
  if (req.body?.addExpense && !hasModule(req.auth.business, "expenses")) {
    throw new suppliers.SupplierError(403, "Expenses are switched off for your business");
  }
  return suppliers.receiveOrder(req.params.id, req.body, req.auth.user);
}));
router.post("/orders/:id/cancel", handle("Could not cancel the order", (req) => suppliers.cancelOrder(req.params.id, req.auth.user)));

router.get("/", handle("Could not load the suppliers", () => suppliers.listSuppliers()));
router.post("/", handle("Could not save the supplier", (req) => suppliers.createSupplier(req.body), 201));
router.put("/:id", handle("Could not save the supplier", (req) => suppliers.updateSupplier(req.params.id, req.body)));
router.delete("/:id", handle("Could not delete the supplier", async (req) => ({ name: (await suppliers.deleteSupplier(req.params.id)).name })));

module.exports = router;
