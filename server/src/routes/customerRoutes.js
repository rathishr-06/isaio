const express = require("express");
const { allow } = require("../middleware/auth");
const { AuthError } = require("../utils/authRules");
const customers = require("../services/customerService");
const logins = require("../services/customerLoginService");

const router = express.Router();
const managers = allow("owner", "manager");
const owner = allow("owner");

function sendError(res, error, message) {
  if (error instanceof customers.CustomerError || error instanceof AuthError) {
    return res.status(error.status).json({ success: false, message: error.message });
  }
  console.error(message, error.message);
  res.status(500).json({ success: false, message });
}

// ---- Staff can use these two while billing ----

router.get("/pick", async (req, res) => {
  try {
    const data = await customers.pickCustomers(req.query.search);
    res.json({ success: true, data });
  } catch (error) {
    sendError(res, error, "Could not search");
  }
});

router.post("/", async (req, res) => {
  try {
    const { _id, name, phone } = await customers.createCustomer(req.body);
    res.status(201).json({ success: true, data: { _id, name, phone } });
  } catch (error) {
    sendError(res, error, "Could not save this person");
  }
});

// ---- What people bought: owners and managers only ----

router.get("/", managers, async (req, res) => {
  try {
    const data = await customers.listCustomers(req.query);
    res.json({ success: true, data });
  } catch (error) {
    sendError(res, error, "Could not load the list");
  }
});

router.get("/:id", managers, async (req, res) => {
  try {
    const data = await customers.getCustomer(req.params.id);
    res.json({ success: true, data });
  } catch (error) {
    sendError(res, error, "Could not load this person");
  }
});

router.put("/:id", managers, async (req, res) => {
  try {
    const data = await customers.updateCustomer(req.params.id, req.body);
    res.json({ success: true, data });
  } catch (error) {
    sendError(res, error, "Could not save the changes");
  }
});

router.delete("/:id", managers, async (req, res) => {
  try {
    const { name } = await customers.deleteCustomer(req.params.id);
    res.json({ success: true, data: { name } });
  } catch (error) {
    sendError(res, error, "Could not delete this person");
  }
});

// ---- A customer's login: only the owner decides who can sign in ----

router.get("/:id/login", owner, async (req, res) => {
  try {
    await customers.findCustomer(req.params.id);
    const data = await logins.getCustomerLogin(req.auth.business._id, req.params.id);
    res.json({ success: true, data });
  } catch (error) {
    sendError(res, error, "Could not load the login");
  }
});

router.post("/:id/login", owner, async (req, res) => {
  try {
    await customers.findCustomer(req.params.id);
    const data = await logins.addCustomerLogin(req.auth.business._id, req.params.id, req.body?.login, req.auth.user._id);
    res.status(201).json({ success: true, data });
  } catch (error) {
    sendError(res, error, "Could not add the login");
  }
});

router.patch("/:id/login", owner, async (req, res) => {
  try {
    await customers.findCustomer(req.params.id);
    const data = await logins.switchCustomerLogin(req.auth.business._id, req.params.id, req.body?.active);
    res.json({ success: true, data });
  } catch (error) {
    sendError(res, error, "Could not change the login");
  }
});

router.post("/:id/login/reset", owner, async (req, res) => {
  try {
    await customers.findCustomer(req.params.id);
    const data = await logins.resetCustomerPassword(req.auth.business._id, req.params.id, req.auth.user._id);
    res.json({ success: true, data });
  } catch (error) {
    sendError(res, error, "Could not reset the password");
  }
});

module.exports = router;
