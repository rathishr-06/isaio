const express = require("express");
const auth = require("../services/authService");
const sessions = require("../services/sessionService");
const { AuthError } = require("../utils/authRules");
const {
  describeSession,
  readToken,
  setSessionCookie,
  clearSessionCookie,
  requireSignIn,
  wantedBusiness,
} = require("../middleware/auth");

const router = express.Router();

function sendError(res, error, message) {
  if (error instanceof AuthError) {
    return res.status(error.status).json({ success: false, message: error.message });
  }
  console.error(message, error.message);
  res.status(500).json({ success: false, message });
}

// Starts a session, sets the cookie and tells the browser who is signed in.
async function sendNewSession(res, user, business, status = 200) {
  const { token, lifetimeMs } = await sessions.startSession(user, business?._id);
  setSessionCookie(res, { token, lifetimeMs });
  const session = await sessions.findSession(token);
  res.status(status).json({ success: true, data: describeSession(session) });
}

// Who is signed in, or what the sign-in page needs to show
router.get("/session", async (req, res) => {
  try {
    const session = await sessions.findSession(readToken(req), wantedBusiness(req));
    if (session) return res.json({ success: true, data: describeSession(session) });

    const firstTime = !(await auth.hasUsers());
    res.json({ success: true, data: { user: null, firstTime } });
  } catch (error) {
    sendError(res, error, "Could not check your sign-in");
  }
});

router.post("/signup", async (req, res) => {
  try {
    const { user, business } = await auth.signUp(req.body);
    await sendNewSession(res, user, business, 201);
  } catch (error) {
    sendError(res, error, "Could not create your account");
  }
});

router.post("/signin", async (req, res) => {
  try {
    const { user } = await auth.signIn(req.body);
    await sessions.endSession(readToken(req)); // the old session on this browser
    await sendNewSession(res, user, null);
  } catch (error) {
    sendError(res, error, "Could not sign you in");
  }
});

router.post("/signout", async (req, res) => {
  try {
    await sessions.endSession(readToken(req));
    clearSessionCookie(res);
    res.json({ success: true });
  } catch (error) {
    sendError(res, error, "Could not sign you out");
  }
});

router.post("/password", requireSignIn, async (req, res) => {
  try {
    const user = await auth.changePassword(req.auth.user._id, req.body);
    await sendNewSession(res, user, req.auth.business);
  } catch (error) {
    sendError(res, error, "Could not change your password");
  }
});

module.exports = router;
