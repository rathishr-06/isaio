const express = require("express");
const { needs } = require("../middleware/auth");
const portal = require("../services/portalService");

// Pages for a signed-in customer. app.js only lets the customer role in.
const router = express.Router();

function sendError(res, error, message) {
  if (error instanceof portal.PortalError || error instanceof portal.AppointmentError) {
    return res.status(error.status).json({ success: false, message: error.message });
  }
  console.error(message, error.message);
  res.status(500).json({ success: false, message });
}

router.get("/", async (req, res) => {
  try {
    const data = await portal.getMyPage(req.auth.user.customer, req.auth.business);
    res.json({ success: true, data });
  } catch (error) {
    sendError(res, error, "Could not load your page");
  }
});

router.post("/appointments", needs("appointments"), async (req, res) => {
  try {
    const data = await portal.requestAppointment(req.auth.user.customer, req.body);
    res.status(201).json({ success: true, data });
  } catch (error) {
    sendError(res, error, "Could not send your request");
  }
});

router.post("/appointments/:id/withdraw", needs("appointments"), async (req, res) => {
  try {
    const data = await portal.withdrawRequest(req.auth.user.customer, req.params.id);
    res.json({ success: true, data });
  } catch (error) {
    sendError(res, error, "Could not cancel your request");
  }
});

module.exports = router;
