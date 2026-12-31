const { cleanPhone } = require("./contact");

// Checks for what people type when signing in or adding a login.

// An error with a message that is safe to show to the user
class AuthError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function validName(value, message) {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || name.length > 80) throw new AuthError(400, message);
  return name;
}

// A login is an email address or a 10-digit mobile number. Returns null for anything else.
// "98765 43210" and "+91 9876543210" become the same number.
function cleanLogin(value) {
  if (typeof value !== "string") return null;
  const text = value.trim().toLowerCase();

  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);
  if (isEmail && text.length <= 120) return text;

  const digits = cleanPhone(text);
  const isMobile = /^[6-9]\d{9}$/.test(digits);
  return isMobile ? digits : null;
}

function validLogin(value) {
  const login = cleanLogin(value);
  if (!login) throw new AuthError(400, "Enter an email address or a 10-digit mobile number");
  return login;
}

function validPassword(value) {
  if (typeof value !== "string" || value.length < 8 || value.length > 128) {
    throw new AuthError(400, "Use a password of 8 characters or more");
  }
  return value;
}

function validRole(role) {
  if (role !== "manager" && role !== "staff") throw new AuthError(400, "Choose Manager or Staff");
  return role;
}

module.exports = { AuthError, validName, cleanLogin, validLogin, validPassword, validRole };
