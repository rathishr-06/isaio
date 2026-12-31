// "+91 98765 43210" and "9876543210" are the same number.
const cleanPhone = (value) => value.replace(/[\s()-]/g, "").replace(/^(\+91|91(?=\d{10}$)|0(?=\d{10}$))/, "");

// Reads a name, phone and email from a request. `refuse` makes the error to throw.
function readContact(body, refuse) {
  const text = (key) => (typeof body?.[key] === "string" ? body[key].trim() : "");
  const name = text("name");
  const phone = cleanPhone(text("phone"));
  const email = text("email").toLowerCase();
  if (!name || name.length > 80) throw refuse("Enter a name of up to 80 characters");
  if (phone && !/^\+?\d{6,15}$/.test(phone)) throw refuse("Enter a valid phone number");
  if (email && (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) throw refuse("Enter a valid email address");
  return { name, phone, email };
}

module.exports = { cleanPhone, readContact };
