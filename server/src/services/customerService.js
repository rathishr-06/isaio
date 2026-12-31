const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const Customer = require("../models/Customer");
const Sale = require("../models/Sale");
const Subscription = require("../models/Subscription");
const { removeCustomerLogin } = require("./customerLoginService");
const { cleanPhone, readContact } = require("../utils/contact");
const { currentBusiness } = require("../utils/tenant");
const { periodRange, roundMoney } = require("../utils/shopTime");

const LIST_LIMIT = 100;
const PICK_LIMIT = 8;
const HISTORY_LIMIT = 50;
const NOTHING_BOUGHT = { spent: 0, purchases: 0, lastAt: null };

class CustomerError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---- Add, change and delete ----

function validateCustomer(body) {
  return readContact(body, (message) => new CustomerError(400, message));
}

// MongoDB refuses a second person with the same phone number (error 11000).
async function explainSaveError(error, phone) {
  if (error.code !== 11000) return error;
  const other = await Customer.findOne({ phone }).lean();
  const name = other ? other.name : "someone else";
  return new CustomerError(409, `That phone number is already saved for ${name}`);
}

async function createCustomer(body) {
  const details = validateCustomer(body);
  try {
    return await Customer.create(details);
  } catch (error) {
    throw await explainSaveError(error, details.phone);
  }
}

async function findCustomer(id) {
  const customer = mongoose.isObjectIdOrHexString(id) ? await Customer.findById(id).lean() : null;
  if (!customer) throw new CustomerError(404, "This person is no longer in your list");
  return customer;
}

async function updateCustomer(id, body) {
  const details = validateCustomer(body);
  await findCustomer(id);
  try {
    return await Customer.findByIdAndUpdate(id, details, { returnDocument: "after", runValidators: true }).lean();
  } catch (error) {
    throw await explainSaveError(error, details.phone);
  }
}

// Removes the person and their link to past sales. The sales and every total stay.
async function deleteCustomer(id) {
  await findCustomer(id);
  return mongoose.connection.transaction(async (session) => {
    const customer = await Customer.findByIdAndDelete(id, { session }).lean();
    await Sale.updateMany({ customer: id }, { customer: null }, { session });
    await Subscription.updateMany({ customer: id }, { customer: null }, { session });

    // Someone who is gone can't come, so their bookings free up the time.
    await Appointment.updateMany(
      { customer: id, status: { $in: ["requested", "booked"] } },
      { status: "cancelled" },
      { session },
    );
    await Appointment.updateMany({ customer: id }, { customer: null }, { session });

    await removeCustomerLogin(currentBusiness(), customer._id, session);
    return customer;
  });
}

// ---- Search ----

// Finds the text as typed, even when it has special characters like "." or "+".
function containsText(text) {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(escaped, "i");
}

// Builds the filter for a name or phone number search.
function searchFilter(search) {
  const text = typeof search === "string" ? search.trim().slice(0, 80) : "";
  if (!text) return {};

  const conditions = [{ name: containsText(text) }];
  const digits = cleanPhone(text);
  if (/^\+?\d{3,}$/.test(digits)) conditions.push({ phone: containsText(digits) });
  return { $or: conditions };
}

// For choosing someone while billing. Staff use this too, so it needs a search
// and gives only a name and number.
async function pickCustomers(search) {
  if (typeof search !== "string" || search.trim().length < 2) return [];
  return Customer.find(searchFilter(search)).select("name phone").sort({ name: 1 }).limit(PICK_LIMIT).lean();
}

// ---- What people bought ----

// Returns a Map: customer id -> { spent, purchases, lastAt }. Cancelled sales don't count.
async function purchaseTotals(filter = {}) {
  const rows = await Sale.aggregate([
    { $match: { cancelledAt: null, customer: { $ne: null }, ...filter } },
    {
      $group: {
        _id: "$customer",
        spent: { $sum: "$total" },
        purchases: { $sum: 1 },
        lastAt: { $max: "$soldAt" },
      },
    },
  ]);

  const totals = new Map();
  for (const row of rows) {
    totals.set(String(row._id), {
      spent: roundMoney(row.spent),
      purchases: row.purchases,
      lastAt: row.lastAt,
    });
  }
  return totals;
}

function sortCustomers(rows, sort) {
  return rows.sort((a, b) => {
    let order = 0;
    if (sort === "recent") order = (b.lastAt || 0) - (a.lastAt || 0);
    else if (sort !== "name") order = b.spent - a.spent;
    return order || a.name.localeCompare(b.name);
  });
}

async function listCustomers({ search, sort = "spent" } = {}, now = new Date()) {
  const [people, totals, count] = await Promise.all([
    Customer.find(searchFilter(search)).select("name phone email").lean(),
    purchaseTotals(),
    Customer.countDocuments({}),
  ]);

  const rows = people.map((person) => {
    const bought = totals.get(String(person._id)) || NOTHING_BOUGHT;
    return { ...person, ...bought };
  });
  sortCustomers(rows, sort);

  const { from } = periodRange("last30", now);
  const buyers = [...totals.values()];
  return {
    customers: rows.slice(0, LIST_LIMIT),
    found: rows.length,
    count,
    recent: buyers.filter((buyer) => buyer.lastAt >= from).length,
    returning: buyers.filter((buyer) => buyer.purchases > 1).length,
  };
}

async function getCustomer(id) {
  const customer = await findCustomer(id);
  const [totals, sales] = await Promise.all([
    purchaseTotals({ customer: customer._id }),
    Sale.find({ customer: customer._id })
      .select("items.name items.quantity total units soldAt employeeName cancelledAt")
      .sort({ soldAt: -1, _id: -1 })
      .limit(HISTORY_LIMIT)
      .lean(),
  ]);

  const { spent, purchases, lastAt } = totals.get(String(customer._id)) || NOTHING_BOUGHT;
  const average = purchases > 0 ? roundMoney(spent / purchases) : 0;
  return { customer, spent, purchases, lastAt, average, sales };
}

// For the AI assistant: who bought in a period, and how much
async function summariseCustomers(period, now = new Date()) {
  const { label, from, to } = periodRange(period, now);
  const filter = {};
  if (from || to) filter.soldAt = {};
  if (from) filter.soldAt.$gte = from;
  if (to) filter.soldAt.$lt = to;

  const [count, totals, unnamed] = await Promise.all([
    Customer.countDocuments({}),
    purchaseTotals(filter),
    Sale.countDocuments({ cancelledAt: null, customer: null, ...filter }),
  ]);

  const topFive = [...totals.entries()].sort((a, b) => b[1].spent - a[1].spent).slice(0, 5);
  const people = await Customer.find({ _id: { $in: topFive.map(([id]) => id) } }).select("name").lean();

  const top = [];
  for (const [id, { spent, purchases }] of topFive) {
    const person = people.find((entry) => String(entry._id) === id);
    if (person) top.push({ name: person.name, spent, purchases });
  }
  return { label, count, buyers: totals.size, unnamed, top };
}

module.exports = {
  CustomerError,
  findCustomer,
  createCustomer,
  updateCustomer,
  deleteCustomer,
  listCustomers,
  pickCustomers,
  getCustomer,
  summariseCustomers,
};
