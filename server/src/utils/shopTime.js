const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// Days and months follow Indian time, whatever the server's clock is set to.
const dayKey = (date) => new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
// Minutes since midnight in India, so 9:30 am is 570
function minuteOfDay(date) {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}
const startOfDay = (key) => new Date(`${key}T00:00:00+05:30`);

function monthKeyBefore(key, months) {
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 - months, 1)).toISOString().slice(0, 7);
}

// `period` is a name such as "month", or two calendar days: { from, to }, both included.
function periodRange(period, now = new Date()) {
  if (period && typeof period === "object") {
    const { from, to } = period;
    return { label: `${from} to ${to}`, from: startOfDay(from), to: new Date(startOfDay(to).getTime() + DAY_MS) };
  }
  const today = dayKey(now);
  const todayStart = startOfDay(today);
  const month = today.slice(0, 7);
  const daysAgo = (days) => new Date(todayStart.getTime() - days * DAY_MS);

  switch (period) {
    case "today":
      return { label: "Today", from: todayStart };
    case "yesterday":
      return { label: "Yesterday", from: daysAgo(1), to: todayStart };
    case "week":
      return { label: "Last 7 days", from: daysAgo(6) };
    case "last30":
      return { label: "Last 30 days", from: daysAgo(29) };
    case "lastMonth":
      return {
        label: "Last month",
        from: startOfDay(`${monthKeyBefore(month, 1)}-01`),
        to: startOfDay(`${month}-01`),
      };
    // The same number of days as this month has had, so the two months compare fairly.
    case "lastMonthSoFar": {
      const from = startOfDay(`${monthKeyBefore(month, 1)}-01`);
      const monthStart = startOfDay(`${month}-01`);
      const days = Number(today.slice(8));
      const to = new Date(Math.min(from.getTime() + days * DAY_MS, monthStart.getTime()));
      const wholeMonth = to.getTime() === monthStart.getTime();
      return { label: wholeMonth ? "last month" : days === 1 ? "the 1st of last month" : `the first ${days} days of last month`, from, to };
    }
    case "year":
      return { label: "This year", from: startOfDay(`${today.slice(0, 4)}-01-01`) };
    case "all":
      return { label: "All time" };
    default:
      return { label: "This month", from: startOfDay(`${month}-01`) };
  }
}

// Oldest first, ending with today.
function recentDays(count, now = new Date()) {
  const todayStart = startOfDay(dayKey(now)).getTime();
  return Array.from({ length: count }, (_, i) => dayKey(new Date(todayStart - (count - 1 - i) * DAY_MS)));
}

// Oldest first, ending with this month.
function recentMonths(count, now = new Date()) {
  const month = dayKey(now).slice(0, 7);
  return Array.from({ length: count }, (_, i) => monthKeyBefore(month, count - 1 - i));
}

// "2026-02-30" looks like a date but isn't one.
function isRealDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const addDays = (key, days) => new Date(Date.parse(key) + days * DAY_MS).toISOString().slice(0, 10);

// The last day a plan covers. One month from 15 January ends on 14 February. When the month it
// ends in is too short, such as one month from 31 January, it ends on that month's last day.
function planEnd(startsOn, { count, unit }) {
  if (unit === "day") return addDays(startsOn, count - 1);
  const [year, month, day] = startsOn.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month + count, 0)).toISOString().slice(0, 10);
  return day > Number(lastDay.slice(8)) ? lastDay : addDays(`${lastDay.slice(0, 8)}${String(day).padStart(2, "0")}`, -1);
}

const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

module.exports = { minuteOfDay, addDays, planEnd, dayKey, isRealDate, startOfDay, periodRange, recentDays, recentMonths, roundMoney };
