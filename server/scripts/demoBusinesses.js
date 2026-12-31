// Creates one demo business for every other business type, with two months of made-up records.
// The demo logins open all of them, so one sign-in is enough to see every type.
const mongoose = require("mongoose");
const Appointment = require("../src/models/Appointment");
const AuditEntry = require("../src/models/AuditEntry");
const Business = require("../src/models/Business");
const Customer = require("../src/models/Customer");
const Decision = require("../src/models/Decision");
const DiningTable = require("../src/models/DiningTable");
const Employee = require("../src/models/Employee");
const Expense = require("../src/models/Expense");
const Membership = require("../src/models/Membership");
const Product = require("../src/models/Product");
const PurchaseOrder = require("../src/models/PurchaseOrder");
const Sale = require("../src/models/Sale");
const StockMovement = require("../src/models/StockMovement");
const Subscription = require("../src/models/Subscription");
const Supplier = require("../src/models/Supplier");
const TableOrder = require("../src/models/TableOrder");
const { addDays, planEnd, recentDays, startOfDay } = require("../src/utils/shopTime");
const { runAsBusiness } = require("../src/utils/tenant");

const DAYS = 62;
const HOUR_MS = 60 * 60 * 1000;

const PEOPLE = [
  "Lakshmi", "Murugan", "Fathima", "Senthil", "Revathi", "Joseph", "Anitha", "Karthik", "Selvi", "Ramesh",
  "Geetha", "Imran", "Divya", "Prakash", "Mary", "Vignesh", "Sumathi", "Balu", "Nithya", "Ganesh",
  "Shanthi", "Dinesh", "Kala", "Abdul", "Preethi", "Mohan", "Usha", "Santhosh", "Jaya", "Peter",
];

// [name, category, price, cost, usual stock]. Without a stock number it is a service.
// The first item with stock stops being delivered in the last days, so the app has something to warn about.
const DEMO_BUSINESSES = [
  {
    name: "Nila Fashions (Demo)",
    type: "Retail shop",
    bills: 14,
    rent: 12000,
    staffRole: "Sales assistant",
    items: [
      ["Cotton Shirt", "Men", 650, 430, 40], ["Jeans", "Men", 1200, 820, 30], ["Kurti", "Women", 550, 340, 40],
      ["Cotton Saree", "Women", 950, 640, 30], ["Kids T-shirt", "Kids", 280, 170, 50], ["Alteration", "Service", 80, 0],
    ],
  },
  {
    name: "Nalam Clinic (Demo)",
    type: "Clinic",
    bills: 16,
    rent: 15000,
    staffRole: "Receptionist",
    expert: { name: "Dr. Priya", role: "Doctor", salary: 45000 },
    items: [
      ["Consultation", "Service", 300, 0], ["Follow-up visit", "Service", 150, 0], ["Dressing", "Service", 120, 30],
      ["Bandage roll", "Supplies", 40, 22, 60], ["Face mask pack", "Supplies", 60, 35, 60],
    ],
  },
  {
    name: "Shakthi Gym (Demo)",
    type: "Gym",
    bills: 8,
    rent: 14000,
    staffRole: "Front desk",
    expert: { name: "Vikram", role: "Trainer", salary: 16000 },
    items: [
      ["Personal training session", "Service", 400, 150], ["Protein shake", "Drinks", 120, 70, 50], ["Water bottle", "Drinks", 20, 12, 60],
    ],
    plans: [["Monthly plan", 1200, 1], ["Quarterly plan", 3200, 3]],
  },
  {
    name: "Selvi Grocery (Demo)",
    type: "Grocery store",
    bills: 28,
    rent: 7000,
    staffRole: "Cashier",
    items: [
      ["Ponni Rice 5 kg", "Grains", 340, 285, 50], ["Urad Dal 1 kg", "Grains", 150, 122, 60], ["Coconut Oil 500 ml", "Oil", 140, 112, 60],
      ["Salt 1 kg", "Daily needs", 25, 18, 80], ["Washing Soap", "Daily needs", 30, 22, 80],
    ],
  },
  {
    name: "Arogya Pharmacy (Demo)",
    type: "Pharmacy",
    bills: 28,
    rent: 9000,
    staffRole: "Billing assistant",
    items: [
      ["Cough syrup 100 ml", "Syrup", 95, 68, 60], ["Pain relief gel", "Skin care", 110, 78, 60], ["ORS sachet", "Daily health", 22, 14, 90],
      ["Vitamin C strip", "Daily health", 45, 30, 90], ["Digital thermometer", "Devices", 220, 150, 40],
    ],
  },
  {
    name: "Madurai Tiffin (Demo)",
    type: "Restaurant",
    bills: 45,
    rent: 16000,
    staffRole: "Waiter",
    items: [
      ["Water bottle 1 L", "Drinks", 20, 12, 160], ["Idli set", "Tiffin", 40, 16], ["Masala Dosa", "Tiffin", 70, 30],
      ["Pongal", "Tiffin", 55, 24], ["Meals", "Lunch", 110, 58], ["Filter Coffee", "Drinks", 25, 9],
    ],
    tables: 6,
  },
  {
    name: "Thendral Services (Demo)",
    type: "Other",
    bills: 12,
    rent: 6000,
    staffRole: "Service assistant",
    items: [
      ["Ink cartridge", "Supplies", 550, 420, 30], ["Photo frame", "Gifts", 250, 160, 40], ["Printing", "Service", 50, 15],
      ["Lamination", "Service", 40, 12], ["Passport photos", "Service", 100, 25],
    ],
  },
];

const newId = () => new mongoose.Types.ObjectId();

function buildEmployees(demo, joinedOn) {
  const employees = [
    { _id: newId(), name: "Kavitha", role: demo.staffRole, salary: 11000, joinedOn },
    { _id: newId(), name: "Arun", role: "Manager", salary: 16000, joinedOn },
  ];
  if (demo.expert) employees.push({ _id: newId(), ...demo.expert, joinedOn });
  return employees;
}

function buildProducts(demo, createdAt) {
  const products = demo.items.map(([name, category, price, costPrice, stock]) => ({
    _id: newId(),
    name,
    category,
    price,
    costPrice,
    type: stock ? "product" : "service",
    quantity: 0,
    lowStockThreshold: stock ? Math.round(stock / 4) : 0,
    createdAt,
    stock,
  }));
  for (const [name, price, months] of demo.plans || []) {
    products.push({
      _id: newId(),
      name,
      category: "Membership",
      price,
      costPrice: 0,
      type: "service",
      lowStockThreshold: 0,
      duration: { count: months, unit: "month" },
      createdAt,
    });
  }
  return products;
}

// Builds every record in time order, so stock, its history and the sales always agree.
function buildRecords(demo, staffUserId, now, random) {
  const days = recentDays(DAYS, now);
  const today = days.at(-1);
  const timeOn = (day, hour) => new Date(startOfDay(day).getTime() + hour * HOUR_MS);
  const opened = timeOn(days[0], 8);

  const employees = buildEmployees(demo, days[0]);
  const products = buildProducts(demo, opened);
  const customers = PEOPLE.map((name, index) => ({ _id: newId(), name, phone: `90000000${index + 10}`, createdAt: opened }));
  const suppliers = [{ _id: newId(), name: "City Distributors", phone: "9000000103", createdAt: opened }];
  const stocked = products.filter((product) => product.type === "product");
  const forSale = products.filter((product) => !product.duration);
  const sales = [];
  const movements = [];
  const expenses = [];

  function move(product, type, change, createdAt, extra) {
    movements.push({
      product: product._id,
      productName: product.name,
      type,
      previousQuantity: product.quantity,
      change,
      newQuantity: product.quantity + change,
      createdAt,
      ...extra,
    });
    product.quantity += change;
  }

  function sell(lines, customer, soldAt) {
    const _id = newId();
    const items = lines.map(({ product, quantity, startsOn, endsOn }) => ({
      product: product._id,
      name: product.name,
      category: product.category,
      type: product.type,
      unitCost: product.costPrice,
      unitPrice: product.price,
      quantity,
      subtotal: product.price * quantity,
      startsOn,
      endsOn,
    }));
    for (const { product, quantity } of lines) {
      if (product.type === "product") move(product, "sale", -quantity, soldAt, { sale: _id });
    }
    const employee = random() < 0.7 ? employees[0] : employees.at(-1);
    sales.push({
      _id,
      requestId: `demo-${_id}`,
      items,
      units: items.reduce((sum, item) => sum + item.quantity, 0),
      total: items.reduce((sum, item) => sum + item.subtotal, 0),
      customer: customer?._id || null,
      employee: employee._id,
      employeeName: employee.name,
      recordedBy: employee.name === "Kavitha" ? staffUserId : null,
      soldAt,
      createdAt: soldAt,
    });
    return _id;
  }

  function restock(day, daysLeft) {
    let bill = 0;
    for (const product of stocked) {
      const stopped = product === stocked[0] && daysLeft < 6;
      if (stopped || product.quantity > product.stock / 3) continue;
      const units = product.stock - product.quantity;
      move(product, "add", units, timeOn(day, 8), { reason: "Supplier delivery" });
      bill += units * product.costPrice;
    }
    if (bill > 0) expenses.push({ title: "Supplier delivery", category: "Stock purchase", amount: bill, date: day });
  }

  function payBills(day) {
    const date = Number(day.slice(8));
    if (date === 1) {
      const salaries = employees.reduce((sum, employee) => sum + employee.salary, 0);
      expenses.push({ title: "Rent", category: "Rent", amount: demo.rent, date: day });
      expenses.push({ title: "Staff salaries", category: "Salaries", amount: salaries, date: day });
    }
    if (date === 5) expenses.push({ title: "EB bill", category: "Electricity", amount: 2400, date: day });
  }

  for (const product of stocked) move(product, "opening", product.stock, opened);

  days.forEach((day, index) => {
    if (index > 0 && timeOn(day, 8) <= now) restock(day, DAYS - 1 - index);
    payBills(day);

    const count = Math.round(demo.bills * (0.8 + random() * 0.4));
    const times = Array.from({ length: count }, () => timeOn(day, 9 + random() * 11)).sort((a, b) => a - b);
    for (const soldAt of times) {
      if (soldAt > now) break;
      const lines = [];
      for (const product of forSale) {
        const quantity = 1 + Math.floor(random() * 2);
        const inStock = product.type === "service" || product.quantity >= quantity;
        if (inStock && random() < 1.6 / forSale.length) lines.push({ product, quantity });
      }
      if (lines.length === 0) continue;
      const customer = random() < 0.4 ? customers[Math.floor(random() * customers.length)] : null;
      sell(lines, customer, soldAt);
    }
  });

  const records = { employees, products, customers, suppliers, sales, movements, expenses };
  records.subscriptions = demo.plans ? buildSubscriptions({ products, customers, days, now, timeOn, sell }) : [];
  records.appointments = demo.type === "Clinic" ? buildAppointments({ customers, employees, today, now }) : [];
  records.tables = buildTables(demo, opened);
  records.orders = demo.tables ? buildOrders({ tables: records.tables, products, now }) : [];
  return records;
}

// Members join on different days. Most renew when a plan ends, and a few don't.
function buildSubscriptions({ products, customers, days, now, timeOn, sell }) {
  const today = days.at(-1);
  const plans = products.filter((product) => product.duration);
  const subscriptions = [];
  customers.forEach((customer, index) => {
    const plan = plans[index % 4 === 3 ? 1 : 0];
    let startsOn = days[(index * 7) % 32];
    while (startsOn <= today && timeOn(startsOn, 10) <= now) {
      const endsOn = planEnd(startsOn, plan.duration);
      const soldAt = timeOn(startsOn, 10);
      const sale = sell([{ product: plan, quantity: 1, startsOn, endsOn }], customer, soldAt);
      subscriptions.push({
        customer: customer._id,
        plan: plan._id,
        planName: plan.name,
        category: plan.category,
        startsOn,
        endsOn,
        sale,
        createdAt: soldAt,
      });
      if (index % 6 === 5) break;
      startsOn = addDays(endsOn, 1);
    }
  });
  return subscriptions;
}

// Six visits today and three tomorrow. Names and times only, no medical details.
function buildAppointments({ customers, employees, today, now }) {
  const doctor = employees.find((employee) => employee.role === "Doctor");
  const book = (customer, date, start, status) => {
    const requestId = `demo-${newId()}`;
    return { customer: customer._id, employee: doctor._id, date, start, minutes: 30, status, requestId, createdAt: now };
  };
  const visits = customers.slice(0, 6).map((customer, index) => book(customer, today, 600 + index * 60, "booked"));
  const later = customers.slice(6, 9).map((customer, index) => book(customer, addDays(today, 1), 600 + index * 60, "booked"));
  return [...visits, ...later];
}

function buildTables(demo, createdAt) {
  return Array.from({ length: demo.tables || 0 }, (_, index) => ({ _id: newId(), name: `Table ${index + 1}`, createdAt }));
}

// Two tables are eating now.
function buildOrders({ tables, products, now }) {
  const line = (product, quantity) => ({ product: product._id, name: product.name, quantity });
  const orders = [
    { table: tables[0], items: [line(products[2], 2), line(products[5], 2)] },
    { table: tables[2], items: [line(products[4], 3)] },
  ];
  return orders.map(({ table, items }, index) => ({
    number: index + 1,
    table: table._id,
    tableName: table.name,
    items,
    openedBy: "Kavitha",
    requestId: `demo-${newId()}`,
    createdAt: now,
  }));
}

function membershipFor(account, business, records) {
  const employee = records.employees.find(({ name }) => name === account.name);
  return {
    user: account._id,
    business: business._id,
    role: account.role,
    employee: employee?._id || null,
    customer: account.role === "customer" ? records.customers[0]._id : null,
  };
}

async function fillBusiness(business, demo, accounts, now, { prepare, random }) {
  const staff = accounts.find((account) => account.role === "staff");
  const records = buildRecords(demo, staff._id, now, random);
  business.set({ name: demo.name, type: demo.type, demo: true, moduleChoices: {}, status: "active" });

  const groups = await runAsBusiness(business._id, async () => [
    [Customer, await prepare(Customer, records.customers)],
    [Supplier, await prepare(Supplier, records.suppliers)],
    [Employee, await prepare(Employee, records.employees)],
    [Product, await prepare(Product, records.products)],
    [Sale, await prepare(Sale, records.sales)],
    [StockMovement, await prepare(StockMovement, records.movements)],
    [Expense, await prepare(Expense, records.expenses)],
    [Subscription, await prepare(Subscription, records.subscriptions)],
    [Appointment, await prepare(Appointment, records.appointments)],
    [DiningTable, await prepare(DiningTable, records.tables)],
    [TableOrder, await prepare(TableOrder, records.orders)],
    // Nothing new for these. The old ones are cleared.
    [PurchaseOrder, []],
    [Decision, []],
    [AuditEntry, []],
  ]);

  // All or nothing: a failure leaves this demo as it was.
  await mongoose.connection.transaction(async (session) => {
    const mine = { business: business._id };
    await business.save({ session });
    for (const [Model, documents] of groups) {
      await Model.collection.deleteMany(mine, { session });
      if (documents.length > 0) await Model.collection.insertMany(documents, { session });
    }
    await Membership.deleteMany({ ...mine, user: { $in: accounts.map((account) => account._id) } }, { session });
    const memberships = accounts.map((account) => membershipFor(account, business, records));
    await Membership.create(memberships, { session, ordered: true });
  });
}

// `accounts` are the demo logins. `first` is the supermarket, which demoData.js looks after.
async function createOtherDemos({ accounts, first, now, prepare, seededRandom }) {
  const owner = accounts.find((account) => account.role === "owner");
  const owned = await Membership.find({ user: owner._id, role: "owner" });
  const ids = owned.map((membership) => membership.business).filter((id) => !id.equals(first._id));
  // Matched by age, not by name or type, because a visitor may have changed those.
  const existing = await Business.find({ _id: { $in: ids }, demo: true }).sort({ _id: 1 });

  for (const [index, demo] of DEMO_BUSINESSES.entries()) {
    const business = existing[index] || new Business();
    await fillBusiness(business, demo, accounts, now, { prepare, random: seededRandom(index + 20) });
  }
  return DEMO_BUSINESSES.length;
}

module.exports = { createOtherDemos, DEMO_BUSINESSES };
