const express = require("express");
const employees = require("../services/employeeService");

const { switchOffEmployeeLogin } = require("../services/teamService");

const router = express.Router();
const PERIODS = ["today", "month", "lastMonth", "last30", "year", "all"];

const handle = (failure, action) => async (req, res) => {
  try {
    await action(req, res);
  } catch (error) {
    if (error instanceof employees.EmployeeError) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    console.error(failure, error.message);
    res.status(500).json({ success: false, message: failure });
  }
};

// Everyone, with what they sold in the chosen period
router.get("/", handle("Could not load employees", async (req, res) => {
  const period = req.query.period || "month";
  if (!PERIODS.includes(period)) throw new employees.EmployeeError(400, "Choose a valid period");
  res.json({ success: true, data: await employees.summariseStaff(period) });
}));

router.post("/", handle("Could not save the employee", async (req, res) => {
  res.status(201).json({ success: true, data: await employees.createEmployee(req.body) });
}));

router.put("/:id", handle("Could not update the employee", async (req, res) => {
  res.json({ success: true, data: await employees.updateEmployee(req.params.id, req.body) });
}));

router.patch("/:id/active", handle("Could not update the employee", async (req, res) => {
  const employee = await employees.setActive(req.params.id, req.body?.active);
  const loginSwitchedOff = !employee.active && (await switchOffEmployeeLogin(req.auth.business._id, employee._id));
  res.json({ success: true, data: { ...employee.toObject(), loginSwitchedOff } });
}));

module.exports = router;
