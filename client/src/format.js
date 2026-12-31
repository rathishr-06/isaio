const number = new Intl.NumberFormat("en-IN");
// Whole rupees stay short (₹50); anything with paise shows both digits (₹35.50).
const rupees = { style: "currency", currency: "INR" };
const wholeMoney = new Intl.NumberFormat("en-IN", { ...rupees, maximumFractionDigits: 0 });
const exactMoney = new Intl.NumberFormat("en-IN", { ...rupees, minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const formatNumber = (value) => number.format(value);
export const formatMoney = (value) => (Number.isInteger(value) ? wholeMoney : exactMoney).format(value);

export function stockStatus(product) {
  if (product.type === "service") return "service";
  if (product.quantity <= 0) return "out";
  if (product.quantity <= (product.lowStockThreshold ?? 10)) return "low";
  return "healthy";
}

// Shop time is Indian time, even if this device is set to another timezone.
const zone = { timeZone: "Asia/Kolkata" };
const dateTime = new Intl.DateTimeFormat("en-IN", { ...zone, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const day = new Intl.DateTimeFormat("en-IN", { ...zone, day: "numeric", month: "short" });

// 9 becomes "9 am"
export const formatHour = (hour) => `${hour % 12 || 12} ${hour % 24 < 12 ? "am" : "pm"}`;

export const formatDateTime = (value) => dateTime.format(new Date(value));
const timeOnly = new Intl.DateTimeFormat("en-IN", { ...zone, hour: "numeric", minute: "2-digit" });
export const formatClockTime = (value) => timeOnly.format(new Date(value));
export const formatDay = (key) => day.format(new Date(`${key}T12:00:00+05:30`));
const date = new Intl.DateTimeFormat("en-IN", { ...zone, day: "numeric", month: "short", year: "numeric" });
export const formatDate = (key) => date.format(new Date(`${key}T12:00:00+05:30`));
const weekday = new Intl.DateTimeFormat("en-IN", { ...zone, weekday: "short" });
export const formatWeekday = (key) => weekday.format(new Date(`${key}T12:00:00+05:30`));
// 570 minutes after midnight is "9:30 am", or "09:30" for a time field
export function formatClock(start, field = false) {
  const hours = Math.floor(start / 60);
  const minutes = String(start % 60).padStart(2, "0");
  return field ? `${String(hours).padStart(2, "0")}:${minutes}` : `${hours % 12 || 12}:${minutes} ${hours < 12 ? "am" : "pm"}`;
}
export function daysLeftText(days) {
  if (days === 0) return "Ends today";
  const text = `${formatNumber(Math.abs(days))} ${Math.abs(days) === 1 ? "day" : "days"}`;
  return days < 0 ? `Ended ${text} ago` : `${text} left`;
}
export const formatMonth = (key, style = "short") =>
  new Intl.DateTimeFormat("en-IN", { ...zone, month: style, year: style === "long" ? "numeric" : undefined }).format(
    new Date(`${key}-15T12:00:00+05:30`),
  );
