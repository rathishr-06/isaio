const express = require("express");
const { addBusiness } = require("../services/membershipService");
const { openBusiness } = require("../services/sessionService");
const { describeSession, readToken } = require("../middleware/auth");
const { describeTypes } = require("../config/businessTypes");
const { AuthError } = require("../utils/authRules");

// The businesses a person can open. These routes work before one is chosen.
const router = express.Router();

function sendError(res, error, message) {
  if (error instanceof AuthError) {
    return res.status(error.status).json({ success: false, message: error.message });
  }
  console.error(message, error.message);
  res.status(500).json({ success: false, message });
}

router.get("/", (req, res) => {
  const { businesses, canAddBusiness } = describeSession(req.auth);
  res.json({ success: true, data: { businesses, canAddBusiness, types: describeTypes() } });
});

// Adds a business and opens it
router.post("/", async (req, res) => {
  try {
    const business = await addBusiness(req.auth.user._id, req.body);
    const session = await openBusiness(readToken(req), String(business._id));
    res.status(201).json({ success: true, data: describeSession(session) });
  } catch (error) {
    sendError(res, error, "Could not add the business");
  }
});

router.post("/:id/open", async (req, res) => {
  try {
    const session = await openBusiness(readToken(req), req.params.id);
    res.json({ success: true, data: describeSession(session) });
  } catch (error) {
    sendError(res, error, "Could not open the business");
  }
});

module.exports = router;
