// Stops one person or computer from flooding the server. Counts are kept in memory, per minute.
const MINUTE_MS = 60 * 1000;

function limit(max, keyOf) {
  let counts = new Map();
  let startedAt = 0;
  return (req, res, next) => {
    const now = Date.now();
    if (now - startedAt >= MINUTE_MS) {
      counts = new Map();
      startedAt = now;
    }
    const key = keyOf(req);
    const count = (counts.get(key) || 0) + 1;
    counts.set(key, count);
    if (count <= max) return next();
    res.set("Retry-After", String(Math.ceil((startedAt + MINUTE_MS - now) / 1000)));
    res.status(429).json({ success: false, message: "Too many requests. Wait a minute, then try again" });
  };
}

const byUser = (req) => String(req.auth.user._id);
const byAddress = (req) => req.ip;

// This server only sends data, so nothing it returns should run, be framed or be cached.
function secureHeaders(req, res, next) {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "Cache-Control": "no-store",
  });
  next();
}

module.exports = { limit, byUser, byAddress, secureHeaders };
