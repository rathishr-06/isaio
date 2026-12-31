const express = require("express");
const team = require("../services/teamService");
const { AuthError } = require("../utils/authRules");

// Logins of managers and staff. app.js only lets the owner in.
const router = express.Router();

function sendError(res, error, message) {
  if (error instanceof AuthError) {
    return res.status(error.status).json({ success: false, message: error.message });
  }
  console.error(message, error.message);
  res.status(500).json({ success: false, message });
}

router.get("/", async (req, res) => {
  try {
    const logins = await team.listLogins(req.auth.business._id);
    res.json({ success: true, data: logins });
  } catch (error) {
    sendError(res, error, "Could not load logins");
  }
});

// The starter password is sent once and can't be looked up later.
// It is null for someone who already had a login.
router.post("/", async (req, res) => {
  try {
    const { user, password } = await team.addLogin(req.auth.business._id, req.body, req.auth.user._id);
    res.json({ success: true, data: { ...user, starterPassword: password } });
  } catch (error) {
    sendError(res, error, "Could not add the login");
  }
});

router.patch("/:id", async (req, res) => {
  try {
    const user = await team.updateLogin(req.auth.business._id, req.params.id, req.body);
    res.json({ success: true, data: user });
  } catch (error) {
    sendError(res, error, "Could not update the login");
  }
});

router.post("/:id/reset", async (req, res) => {
  try {
    const { user, password } = await team.resetPassword(req.auth.business._id, req.params.id, req.auth.user._id);
    res.json({ success: true, data: { ...user, starterPassword: password } });
  } catch (error) {
    sendError(res, error, "Could not reset the password");
  }
});

module.exports = router;
