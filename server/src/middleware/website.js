const path = require("node:path");
const express = require("express");

// Serves the built website (npm run build in client) from the same address as the API.
const WEBSITE_FOLDER = path.join(__dirname, "../../../client/dist");

// Pages may only load scripts, styles and data from this site.
const PAGE_RULES = [
  "default-src 'self'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

function setHeaders(res, file) {
  // Files in assets get a new name when they change, so browsers can keep them.
  const inAssets = path.basename(path.dirname(file)) === "assets";
  res.set({
    "Cache-Control": inAssets ? "public, max-age=31536000, immutable" : "no-cache",
    "Content-Security-Policy": PAGE_RULES,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
  });
}

module.exports = express.static(WEBSITE_FOLDER, { setHeaders });
