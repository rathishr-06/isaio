const express = require("express");
const appointments = require("../services/appointmentService");
const { SaleError } = require("../services/salesService");

const router = express.Router();

const handle = (failure, action, status = 200) => async (req, res) => {
  try {
    res.status(status).json({ success: true, data: await action(req) });
  } catch (error) {
    if (error instanceof appointments.AppointmentError || error instanceof SaleError) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    console.error(failure, error.message);
    res.status(500).json({ success: false, message: failure });
  }
};

router.get("/", handle("Could not load the appointments", (req) => appointments.getDay(req.query.date, req.auth.business)));
router.post("/", handle("Could not book the appointment", (req) => appointments.book(req.body), 201));
router.put("/:id", handle("Could not move the appointment", (req) => appointments.reschedule(req.params.id, req.body)));
router.post("/:id/status", handle("Could not change the appointment", (req) => appointments.setStatus(req.params.id, req.body?.status)));
router.post("/:id/bill", handle("Could not confirm the bill. Check Billing before trying again", (req) => appointments.bill(req.params.id, req.body, req.auth.user, req.auth.business), 201));

module.exports = router;
