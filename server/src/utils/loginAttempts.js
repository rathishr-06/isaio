const { AuthError } = require("./authRules");

// Stops someone from guessing a password by trying again and again.
// Counts are kept in memory: login -> { count, until }
const attempts = new Map();

const MAX_ATTEMPTS = 5;
const LOCK_MS = 15 * 60 * 1000;
const MAX_SAVED = 5000;

function checkNotLocked(login) {
  const entry = attempts.get(login);
  if (!entry) return;

  if (Date.now() > entry.until) {
    attempts.delete(login);
    return;
  }
  if (entry.count >= MAX_ATTEMPTS) {
    throw new AuthError(429, "Too many wrong passwords. Wait 15 minutes, then try again");
  }
}

function removeExpired() {
  const now = Date.now();
  for (const [login, entry] of attempts) {
    if (now > entry.until) attempts.delete(login);
  }
}

function countAttempt(login) {
  if (attempts.size > MAX_SAVED) removeExpired();
  const entry = attempts.get(login);
  const count = entry ? entry.count + 1 : 1;
  attempts.set(login, { count, until: Date.now() + LOCK_MS });
}

function clearAttempts(login) {
  attempts.delete(login);
}

module.exports = { checkNotLocked, countAttempt, clearAttempts };
