// Creates a demo business for every business type, with two months of made-up sales, for showing the app.
// Run it again to bring the dates up to today. Only demo businesses are ever changed.
//   npm run demo-data
require("dotenv").config();
const fs = require("node:fs");
const path = require("node:path");
const mongoose = require("mongoose");
const AuditEntry = require("../src/models/AuditEntry");
const Business = require("../src/models/Business");
const Decision = require("../src/models/Decision");
const Customer = require("../src/models/Customer");
const Employee = require("../src/models/Employee");
const Expense = require("../src/models/Expense");
const Membership = require("../src/models/Membership");
const Product = require("../src/models/Product");
const PurchaseOrder = require("../src/models/PurchaseOrder");
const Sale = require("../src/models/Sale");
const StockMovement = require("../src/models/StockMovement");
const Supplier = require("../src/models/Supplier");
const User = require("../src/models/User");
const { createOtherDemos } = require("./demoBusinesses");
const { addMissingMemberships } = require("../src/services/membershipService");
const { hashPassword, starterPassword } = require("../src/utils/password");
const { recentDays, roundMoney, startOfDay } = require("../src/utils/shopTime");
const { runAsBusiness } = require("../src/utils/tenant");

const DAYS = 62; // always covers the whole of last month
const HOUR_MS = 60 * 60 * 1000;
const LOGINS_FILE = path.join(__dirname, "..", "demo-logins.txt");

// perDay is roughly how many units sell each day.
// "ending" products stop being delivered, so the app has something to warn about.
const PRODUCTS = [
  { name: "Milk 500 ml", category: "Dairy", price: 30, costPrice: 26, perDay: 48, ending: 8.5 },
  { name: "Curd 500 g", category: "Dairy", price: 38, costPrice: 31, perDay: 20 },
  { name: "Ghee 500 ml", category: "Dairy", price: 310, costPrice: 325, perDay: 3 },
  { name: "Basmati Rice 5 kg", category: "Grocery", price: 640, costPrice: 545, perDay: 6 },
  { name: "Toor Dal 1 kg", category: "Grocery", price: 165, costPrice: 138, perDay: 14, ending: 5 },
  { name: "Sugar 1 kg", category: "Grocery", price: 46, costPrice: 40, perDay: 22 },
  { name: "Wheat Flour 1 kg", category: "Grocery", price: 58, costPrice: 47, perDay: 18 },
  { name: "Sunflower Oil 1 L", category: "Grocery", price: 155, costPrice: 134, perDay: 16 },
  { name: "Tea Powder 250 g", category: "Grocery", price: 145, costPrice: 114, perDay: 8 },
  { name: "Biscuits", category: "Snacks", price: 30, costPrice: 23, perDay: 32 },
  { name: "Soft Drink 750 ml", category: "Snacks", price: 40, costPrice: 31, perDay: 20 },
  { name: "Bath Soap", category: "Home care", price: 42, costPrice: 32, perDay: 16 },
  { name: "Detergent 1 kg", category: "Home care", price: 120, costPrice: 92, perDay: 10 },
  { name: "Steel Water Bottle", category: "Home care", price: 450, costPrice: 320, perDay: 0, stock: 24 },
  { name: "Home delivery", type: "service", category: "Service", price: 30, costPrice: 0, perDay: 8 },
];

const EMPLOYEES = [
  { name: "Kavitha", role: "Cashier", department: "Billing", salary: 13000, share: 0.5 },
  { name: "Suresh", role: "Cashier", department: "Billing", salary: 12500, share: 0.32 },
  { name: "Meena", role: "Sales assistant", department: "Floor", salary: 11000, share: 0.18 },
  { name: "Arun", role: "Store manager", department: "Management", salary: 20000, share: 0 },
];

// Made-up people with numbers that aren't in use. Earlier names shop more often.
const CUSTOMERS = [
  "Lakshmi", "Murugan", "Fathima", "Senthil", "Revathi", "Joseph", "Anitha", "Karthik", "Selvi", "Ramesh",
  "Geetha", "Imran", "Divya", "Prakash", "Mary", "Vignesh", "Sumathi", "Balu", "Nithya", "Ganesh",
  "Shanthi", "Dinesh", "Kala", "Abdul", "Preethi", "Mohan", "Usha", "Santhosh", "Jaya", "Peter",
];

// Made-up suppliers and the product categories each one brings
const SUPPLIERS = [
  { name: "Kaveri Dairy", phone: "9000000101", brings: ["Dairy"] },
  { name: "Sri Murugan Traders", phone: "9000000102", brings: ["Grocery"] },
  { name: "City Distributors", phone: "9000000103", brings: ["Snacks", "Home care"] },
];

const LOGINS = [
  { role: "owner", name: "Demo Owner", login: "demo.owner@example.com" },
  { role: "manager", name: "Arun", login: "demo.manager@example.com" },
  { role: "staff", name: "Kavitha", login: "demo.staff@example.com" },
  { role: "customer", name: "Lakshmi", login: "demo.customer@example.com" },
];

// The same numbers every time, so a demo can be rehearsed.
function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Builds every record in time order, so stock, its history and the sales always agree.
function buildRecords(staffUserId, now) {
  const random = seededRandom(7);
  const newId = () => new mongoose.Types.ObjectId();
  // Its own numbers, so the sales themselves stay the same as before.
  const chance = seededRandom(11);
  const days = recentDays(DAYS, now);
  const opened = new Date(startOfDay(days[0]).getTime() + 8 * HOUR_MS);
  const sales = [];
  const movements = [];
  const expenses = [];

  const employees = EMPLOYEES.map(({ share, ...details }) => ({
    ...details,
    _id: newId(),
    joinedOn: days[0],
    createdAt: opened,
    share,
  }));
  const products = PRODUCTS.map(({ perDay, ending, stock, ...details }) => ({
    type: "product",
    ...details,
    _id: newId(),
    quantity: 0,
    lowStockThreshold: details.type === "service" ? 0 : Math.max(5, Math.round(perDay * 2)),
    createdAt: opened,
    perDay,
    ending,
    stock,
  }));

  const people = CUSTOMERS.map((name, index) => ({ _id: newId(), name, phone: `90000000${String(index + 10)}`, createdAt: opened }));

  const suppliers = SUPPLIERS.map(({ brings, ...details }) => ({ ...details, _id: newId(), brings, createdAt: opened }));
  const orders = [];
  function order(supplier, lines, at, extra) {
    const items = lines.map(({ product, units, received }) => ({ product: product._id, name: product.name, ordered: units, received, unitCost: product.costPrice }));
    const _id = newId();
    orders.push({
      _id,
      number: orders.length + 1,
      requestId: `demo-${_id}`,
      supplier: supplier._id,
      supplierName: supplier.name,
      items,
      total: roundMoney(items.reduce((sum, item) => sum + item.ordered * item.unitCost, 0)),
      orderedBy: "Arun",
      createdAt: at,
      ...extra,
    });
    return orders.at(-1);
  }

  function move(product, type, change, at, extra = {}) {
    movements.push({
      product: product._id,
      productName: product.name,
      type,
      previousQuantity: product.quantity,
      change,
      newQuantity: product.quantity + change,
      createdAt: at,
      ...extra,
    });
    product.quantity += change;
  }
  const spend = (title, category, amount, date) => expenses.push({ title, category, amount: roundMoney(amount), date });

  const stocked = products.filter((product) => product.type === "product");
  for (const product of stocked) move(product, "opening", product.stock || Math.ceil(product.perDay * 14), opened);

  const totalPerDay = products.reduce((sum, product) => sum + product.perDay, 0);
  function pickProduct() {
    let point = random() * totalPerDay;
    return products.find((product) => (point -= product.perDay) < 0) || products[0];
  }
  function pickEmployee() {
    let point = random();
    return employees.find((employee) => (point -= employee.share) < 0) || employees[0];
  }

  days.forEach((day, index) => {
    const daysLeft = DAYS - 1 - index;
    const at = (hour) => new Date(startOfDay(day).getTime() + hour * HOUR_MS);
    const dayOfMonth = Number(day.slice(8));

    // Morning delivery of whatever is running low
    if (at(8) <= now && index > 0) {
      let bill = 0;
      const arrived = [];
      for (const product of stocked) {
        if (product.perDay === 0 || (product.ending && daysLeft < 6)) continue;
        const target = product.ending && daysLeft === 6 ? Math.ceil(product.perDay * product.ending) : 0;
        const units = target
          ? Math.max(0, target - product.quantity)
          : product.quantity < product.perDay * 4 ? Math.ceil(product.perDay * 14) : 0;
        if (units === 0) continue;
        arrived.push({ product, units, received: units });
        bill += units * product.costPrice;
      }
      for (const supplier of suppliers) {
        const lines = arrived.filter(({ product }) => supplier.brings.includes(product.category));
        if (lines.length === 0) continue;
        const placed = order(supplier, lines, at(-8), { status: "received", closedAt: at(8), closedBy: "Arun" });
        for (const { product, units } of lines) move(product, "add", units, at(8), { reason: `PO-${placed.number} from ${supplier.name}`, purchaseOrder: placed._id });
      }
      if (bill > 0) spend("Supplier delivery", "Stock purchase", bill, day);
    }

    if (dayOfMonth === 1) {
      spend("Shop rent", "Rent", 14000, day);
      spend("Staff salaries", "Salaries", EMPLOYEES.reduce((sum, employee) => sum + employee.salary, 0), day);
    }
    if (dayOfMonth === 5) spend("EB bill", "Electricity", daysLeft < 31 ? 5200 : 3900, day);
    if (dayOfMonth === 12) spend("Pamphlets", "Marketing", 1500, day);
    if (daysLeft % 9 === 2) spend("Delivery van diesel", "Transport", daysLeft < 9 ? 1450 : 800, day);
    if (daysLeft % 3 === 1) spend("Tea and snacks", "Other", 120, day);
    // Entered twice on purpose, for the expense leak detector
    if (daysLeft === 5 || daysLeft === 4) spend("Internet bill", "Other", 999, day);

    // Weekends are busier, and business grows slowly.
    const weekend = [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());
    const quiet = new Date(`${day}T00:00:00Z`).getUTCDay() === 2; // Tuesday
    const customers = Math.round((weekend ? 84 : quiet ? 46 : 66) * (0.92 + (0.16 * index) / DAYS) * (0.9 + random() * 0.2));
    const times = Array.from({ length: customers }, () => at(9 + random() * 12)).sort((a, b) => a - b);
    for (const soldAt of times) {
      const quantities = new Map();
      for (let line = 0; line < 1 + Math.floor(random() * 4); line++) {
        const product = pickProduct();
        const quantity = 1 + Math.floor(random() * 2);
        quantities.set(product, product.type === "service" ? 1 : (quantities.get(product) || 0) + quantity);
      }
      // Most people who buy tea also take sugar.
      const [tea, sugar] = ["Tea Powder 250 g", "Sugar 1 kg"].map((name) => products.find((product) => product.name === name));
      if (quantities.has(tea) && !quantities.has(sugar) && random() < 0.55) quantities.set(sugar, 1);
      const employee = pickEmployee();
      const cancelled = random() < 0.004;
      if (soldAt > now) continue;

      const _id = newId();
      const items = [];
      for (const [product, wanted] of quantities) {
        const quantity = product.type === "service" ? wanted : Math.min(wanted, product.quantity);
        if (quantity === 0) continue;
        if (product.type === "product") move(product, "sale", -quantity, soldAt, { sale: _id });
        items.push({
          product: product._id,
          name: product.name,
          category: product.category,
          type: product.type,
          unitCost: product.costPrice,
          unitPrice: product.price,
          quantity,
          subtotal: product.price * quantity,
          source: product,
        });
      }
      if (items.length === 0) continue;
      if (cancelled) {
        for (const item of items) {
          if (item.type === "product") move(item.source, "cancel", item.quantity, soldAt, { sale: _id, reason: "Billed by mistake" });
        }
      }
      // About a third of the bills carry a name.
      const named = chance() < 0.35;
      const customer = people[Math.floor(chance() ** 1.3 * people.length)];
      sales.push({
        _id,
        customer: named ? customer._id : null,
        requestId: `demo-${_id}`,
        items: items.map(({ source, ...item }) => item),
        units: items.reduce((sum, item) => sum + item.quantity, 0),
        total: roundMoney(items.reduce((sum, item) => sum + item.subtotal, 0)),
        employee: employee._id,
        employeeName: employee.name,
        recordedBy: employee.name === "Kavitha" ? staffUserId : null,
        soldAt,
        createdAt: soldAt,
        ...(cancelled && { cancelledAt: soldAt, cancelReason: "Billed by mistake" }),
      });
    }
  });

  // One order still on its way, to try receiving it
  const oil = products.find((product) => product.name === "Sunflower Oil 1 L");
  const lastNight = new Date(startOfDay(days.at(-1)).getTime() - 6 * HOUR_MS);
  order(suppliers[1], [{ product: oil, units: 60, received: 0 }], lastNight, { status: "waiting", expectedOn: days.at(-1) });

  return { suppliers, orders, customers: people, employees, products, sales, movements, expenses };
}

// The models' own rules check every record before anything is written.
async function prepare(Model, records) {
  const documents = [];
  for (const record of records) {
    const document = new Model(record);
    await document.validate();
    const createdAt = record.createdAt || new Date(`${record.date}T12:00:00+05:30`);
    documents.push({ ...document.toObject(), createdAt, ...(Model !== StockMovement && { updatedAt: createdAt }), __v: 0 });
  }
  return documents;
}

// `password` is used for every demo login. Without it, each one gets its own starter password.
// `allowFirst` lets the demo be the first thing in a new, empty database.
async function createDemo(now = new Date(), { keepLogins = false, password: chosenPassword, allowFirst = false } = {}) {
  await addMissingMemberships();
  // The very first account takes over records saved before logins existed. That must be the real owner's.
  if (!allowFirst && !(await User.exists({ login: { $nin: LOGINS.map((login) => login.login) } }))) {
    throw new Error("Create your own owner account in the app first, then run this again");
  }

  const oldOwner = await User.findOne({ login: LOGINS[0].login });
  const owned = oldOwner && (await Membership.find({ user: oldOwner._id, role: "owner" }).lean());
  const found = oldOwner && (await Business.findOne({ _id: { $in: owned.map(({ business }) => business) }, demo: true }).sort({ _id: 1 })); // the oldest is the supermarket
  if (oldOwner && !found?.demo) throw new Error(`${LOGINS[0].login} belongs to a business that isn't the demo, so nothing was changed`);
  const business = found || new Business();
  business.set({ name: "Annai Stores (Demo)", type: "Supermarket", demo: true });

  const members = found ? await Membership.find({ business: found._id }).lean() : [];
  const users = await User.find({ _id: { $in: members.map(({ user }) => user) }, login: { $in: LOGINS.map((login) => login.login) } }).lean();
  const existing = users.map((user) => ({ ...user, role: members.find((member) => member.user.equals(user._id)).role }));
  const keep = keepLogins && existing.length === LOGINS.length;
  const accounts = keep ? existing : [];
  for (const login of keep ? [] : LOGINS) {
    const password = chosenPassword || starterPassword();
    // The same person keeps the same id, so any other business they added stays theirs.
    const _id = users.find((user) => user.login === login.login)?._id || new mongoose.Types.ObjectId();
    accounts.push({ ...login, password, _id, passwordHash: await hashPassword(password) });
  }

  const records = buildRecords(accounts.find((account) => account.role === "staff")._id, now);
  const groups = await runAsBusiness(business._id, async () => [
    [Customer, await prepare(Customer, records.customers)],
    [Supplier, await prepare(Supplier, records.suppliers)],
    [PurchaseOrder, await prepare(PurchaseOrder, records.orders)],
    [Employee, await prepare(Employee, records.employees)],
    [Product, await prepare(Product, records.products)],
    [Sale, await prepare(Sale, records.sales)],
    [StockMovement, await prepare(StockMovement, records.movements)],
    [Expense, await prepare(Expense, records.expenses)],
  ]);

  // All or nothing: a failure leaves the previous demo as it was.
  await mongoose.connection.transaction(async (session) => {
    await business.save({ session });
    const mine = { business: business._id };
    // Decisions about the old records mean nothing for the new ones.
    for (const Model of [Decision, AuditEntry]) await Model.collection.deleteMany(mine, { session });
    for (const [Model, documents] of groups) {
      await Model.collection.deleteMany(mine, { session });
      await Model.collection.insertMany(documents, { session });
    }
    const employeeFor = (account) => records.employees.find((employee) => employee.name === account.name)?._id || null;
    // The customer login belongs to the first person in the list.
    const customerFor = (account) => (account.role === "customer" ? records.customers[0]._id : null);
    if (keep) {
      for (const account of accounts) {
        await Membership.updateOne({ user: account._id, ...mine }, { employee: employeeFor(account), customer: customerFor(account) }, { session });
      }
      return;
    }
    // Only the made-up logins are replaced. Anyone the demo owner added keeps theirs.
    await Membership.deleteMany({ ...mine, user: { $in: users.map(({ _id }) => _id) } }, { session });
    await User.deleteMany({ _id: { $in: users.map(({ _id }) => _id) } }, { session });
    await User.create(accounts.map(({ _id, name, login, passwordHash }) => ({ _id, name, login, passwordHash })), { session, ordered: true });
    await Membership.create(
      accounts.map((account) => ({ user: account._id, ...mine, role: account.role, employee: employeeFor(account), customer: customerFor(account) })),
      { session, ordered: true },
    );
  });
  return { business, accounts, records, keptLogins: keep };
}

// The supermarket, and then one business for each other type
async function createAllDemos(now = new Date(), options = {}) {
  const demo = await createDemo(now, options);
  const others = await createOtherDemos({ accounts: demo.accounts, first: demo.business, now, prepare, seededRandom });
  return { ...demo, count: others + 1 };
}

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  const { accounts, count, keptLogins } = await createAllDemos(new Date(), {
    keepLogins: fs.existsSync(LOGINS_FILE),
    password: starterPassword(), // one password for every demo login
  });
  console.log(`${count} demo businesses are ready.`);
  if (keptLogins) return console.log("The logins are the same as before, in server/demo-logins.txt");

  const lines = accounts.map(({ role, login, password }) => `${role.padEnd(8)} ${login.padEnd(26)} ${password}`);
  fs.writeFileSync(
    LOGINS_FILE,
    `Logins for the demo businesses. Each one opens all of them. The figures are made up.\nDelete this file and run "npm run demo-data" to get new passwords.\n\n${lines.join("\n")}\n`,
  );
  console.log("The logins are in server/demo-logins.txt");
}

if (require.main === module) {
  main()
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = { createDemo, createAllDemos, LOGINS };
