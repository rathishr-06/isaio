const Customer = require("../models/Customer");
const Subscription = require("../models/Subscription");
const { addDays, dayKey, planEnd } = require("../utils/shopTime");

const DAY_MS = 24 * 60 * 60 * 1000;
const ENDING_DAYS = 7;
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

// Adds one plan for a member. Without a start date it begins today, or the day after their
// present plan of the same kind ends, so renewing early loses no days.
async function startSubscription({ customer, plan, startsOn, sale = null, requestId }, session, now = new Date()) {
  // Touching the member makes a second renewal at the same moment wait its turn.
  const member = await Customer.findByIdAndUpdate(customer, { $set: { updatedAt: now } }, { session });
  if (!member) return null;
  const today = dayKey(now);
  const last =
    !startsOn && (await Subscription.findOne({ customer, category: plan.category, cancelledAt: null, endsOn: { $gte: today } }).sort({ endsOn: -1 }).session(session));
  const start = startsOn || (last ? addDays(last.endsOn, 1) : today);
  const [subscription] = await Subscription.create(
    [{ customer, plan: plan._id, planName: plan.name, category: plan.category, startsOn: start, endsOn: planEnd(start, plan.duration), sale, requestId }],
    { session },
  );
  return subscription;
}

const cancelForSale = (sale, session) => Subscription.updateMany({ sale, cancelledAt: null }, { cancelledAt: new Date() }, { session });

// One row for each member and kind of plan, with how long they are covered. Those to call come first.
async function listMembers(now = new Date()) {
  const today = dayKey(now);
  const subscriptions = await Subscription.find({ cancelledAt: null, customer: { $ne: null } }).sort({ endsOn: 1, _id: 1 }).lean();
  const people = await Customer.find({ _id: { $in: subscriptions.map((row) => row.customer) } }).select("name phone").lean();
  const names = new Map(people.map((person) => [String(person._id), person]));
  const rows = new Map();
  for (const subscription of subscriptions) {
    const person = names.get(String(subscription.customer));
    if (!person) continue;
    const key = `${person._id}|${subscription.category}`;
    const row = rows.get(key) || { customerId: String(person._id), name: person.name, phone: person.phone, category: subscription.category, startsOn: subscription.startsOn };
    const running = subscription.startsOn <= today && subscription.endsOn >= today;
    rows.set(key, {
      ...row,
      // Where the present stretch began, or the next one begins
      startsOn: row.until >= today ? row.startsOn : subscription.startsOn,
      // The plan running now, otherwise the last one
      planName: running || !row.running ? subscription.planName : row.planName,
      running: running || Boolean(row.running),
      planId: String(subscription.plan), // the latest, offered first when renewing
      until: subscription.endsOn,
    });
  }
  const rank = { ending: 0, expired: 1, active: 2, upcoming: 3 };
  return [...rows.values()]
    .map(({ running, ...row }) => {
      const daysLeft = daysBetween(today, row.until);
      const status = daysLeft < 0 ? "expired" : !running ? "upcoming" : daysLeft <= ENDING_DAYS ? "ending" : "active";
      return { ...row, daysLeft, status };
    })
    .sort(
      (a, b) =>
        rank[a.status] - rank[b.status] ||
        (a.status === "expired" ? b.daysLeft - a.daysLeft : a.daysLeft - b.daysLeft) ||
        a.name.localeCompare(b.name),
    );
}

// Counts people, so someone with two kinds of plan is active once.
async function summariseMembers(now = new Date()) {
  const rows = await listMembers(now);
  const peopleWith = (...statuses) => new Set(rows.filter((row) => statuses.includes(row.status)).map((row) => row.customerId));
  const active = peopleWith("active", "ending");
  const ending = rows.filter((row) => row.status === "ending");
  const expired = rows.filter((row) => row.status === "expired" && !active.has(row.customerId));
  return { total: new Set(rows.map((row) => row.customerId)).size, active: active.size, ending, expired };
}

module.exports = { startSubscription, cancelForSale, listMembers, summariseMembers };
