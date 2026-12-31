const { hasModule, modulesFor } = require("../config/businessTypes");
const { findSession } = require("../services/sessionService");
const { runAsBusiness } = require("../utils/tenant");

const COOKIE = "isaii_session";

// ---- The sign-in cookie ----

function readToken(req) {
  const cookies = (req.headers.cookie || "").split(";").map((cookie) => cookie.trim());
  const found = cookies.find((cookie) => cookie.startsWith(`${COOKIE}=`));
  return found ? found.slice(COOKIE.length + 1) : undefined;
}

function cookieOptions() {
  return {
    httpOnly: true, // page scripts can't read it
    sameSite: "strict", // other websites can't use it
    secure: process.env.NODE_ENV === "production",
    path: "/api",
  };
}

function setSessionCookie(res, { token, lifetimeMs }) {
  res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: lifetimeMs });
}

function clearSessionCookie(res) {
  res.clearCookie(COOKIE, cookieOptions());
}

// The business this browser tab is working in. Two tabs can have different ones open,
// so every request says it, and findSession checks the person really belongs there.
function wantedBusiness(req) {
  return req.get("X-Business") || undefined;
}

// What the browser may know about the person signed in and the business that is open
function describeSession({ user, business, businesses, canAdd }) {
  let openBusiness = null;
  if (business) {
    openBusiness = {
      id: String(business._id),
      name: business.name,
      type: business.type,
      modules: user.role === "customer" ? [] : modulesFor(business),
    };
  }

  return {
    user: {
      name: user.name,
      login: user.login,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
    },
    business: openBusiness,
    businesses: businesses.map((entry) => ({
      id: String(entry.business._id),
      name: entry.business.name,
      type: entry.business.type,
      role: entry.role,
    })),
    canAddBusiness: canAdd,
  };
}

// ---- Checks that run before a route ----

function refuse(res, message) {
  return res.status(403).json({ success: false, message });
}

async function requireSignIn(req, res, next) {
  const session = await findSession(readToken(req), wantedBusiness(req));
  if (!session) return res.status(401).json({ success: false, message: "Sign in to continue" });
  req.auth = session;
  next();
}

function requireOwnPassword(req, res, next) {
  if (req.auth.user.mustChangePassword) return refuse(res, "Set your own password first");
  next();
}

// Everything after this only sees the open business.
function requireBusiness(req, res, next) {
  if (!req.auth.business) {
    return res.status(403).json({ success: false, chooseBusiness: true, message: "Choose a business to continue" });
  }
  runAsBusiness(req.auth.business._id, next);
}

// allow("owner", "manager") lets only those roles through.
function allow(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.auth.user.role)) return refuse(res, "Your login doesn't have access to this");
    next();
  };
}

// Refuses a module this business doesn't use, so hiding it in the menu isn't the only barrier.
function needs(module) {
  return (req, res, next) => {
    if (!hasModule(req.auth.business, module)) return refuse(res, "This module is switched off for your business");
    next();
  };
}

// Changes are only accepted from the app's own pages.
function sameApp(origins) {
  return (req, res, next) => {
    const onlyReads = ["GET", "HEAD", "OPTIONS"].includes(req.method);
    const origin = req.headers.origin;
    if (!onlyReads && origin && !origins.includes(origin)) return refuse(res, "This request came from another site");
    next();
  };
}

module.exports = {
  readToken,
  wantedBusiness,
  describeSession,
  setSessionCookie,
  clearSessionCookie,
  requireSignIn,
  requireOwnPassword,
  requireBusiness,
  allow,
  needs,
  sameApp,
};
