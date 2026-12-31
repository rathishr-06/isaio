const express = require("express");
const { allow } = require("../middleware/auth");
const actions = require("../services/actionService");

const router = express.Router();
const owner = allow("owner");

// Runs a handler and turns any failure into a clear message.
const handle = (failure, action) => async (req, res) => {
  try {
    res.json({ success: true, data: await action(req) });
  } catch (error) {
    if (error instanceof actions.ActionError) return res.status(error.status).json({ success: false, message: error.message });
    console.error(failure, error.message);
    res.status(500).json({ success: false, message: failure });
  }
};
const summary = ({ _id, status, title, result }) => ({ id: String(_id), status, title, result });

// Managers see everything and can say what arrived. Only the owner decides.
router.get("/", handle("Could not load the Action Center", () => actions.getActionCenter()));

router.post("/approve", owner, handle("Could not approve this", async (req) => summary(await actions.approve(req.body || {}, req.auth.user))));
router.post("/reject", owner, handle("Could not save your decision", async (req) => summary(await actions.reject(req.body, req.auth.user))));
router.post("/resolve", owner, handle("Could not save your decision", async (req) => summary(await actions.resolve(req.body, req.auth.user))));

router.post("/:id/receive", handle("Could not add the stock", async (req) => summary(await actions.receive(req.params.id, req.body?.value, req.auth.user))));
router.post("/:id/cancel", owner, handle("Could not cancel the order", async (req) => summary(await actions.cancel(req.params.id, req.body?.note, req.auth.user))));

module.exports = router;
