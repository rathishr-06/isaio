// What each kind of business sees. To support a new kind, add one entry here.
// The menu, the selection page and the access checks all read from this file.

// Every module. Those without `ready` are planned: they show in the menu, marked as planned.
const MODULES = {
  products: { label: "Products & services", ready: true, required: true },
  inventory: { label: "Inventory", ready: true },
  sales: { label: "Sales", ready: true, required: true },
  expenses: { label: "Expenses", ready: true },
  employees: { label: "Employees", ready: true },
  customers: { label: "Customers", ready: true },
  suppliers: { label: "Suppliers & orders", ready: true },
  expiry: { label: "Batches & expiry" },
  appointments: { label: "Appointments", ready: true },
  doctors: { label: "Doctors" },
  memberships: { label: "Memberships", ready: true },
  attendance: { label: "Attendance" },
  orders: { label: "Orders & tables", ready: true },
  kitchen: { label: "Kitchen" },
  reports: { label: "Reports", ready: true },
};

// `modules` is in menu order. `labels` renames a module for that business.
const BUSINESS_TYPES = {
  "Retail shop": {
    title: "Retail Shop",
    group: "Retail",
    description: "Products, stock, sales and profit for your shop",
    modules: ["products", "inventory", "sales", "customers", "suppliers", "expenses", "employees", "reports"],
  },
  Clinic: {
    title: "Clinic / Healthcare",
    group: "Healthcare",
    description: "Patients, appointments, billing, medical stock and clinic expenses",
    modules: ["customers", "appointments", "doctors", "products", "sales", "inventory", "suppliers", "expenses", "employees", "reports"],
    labels: { customers: "Patients", products: "Services & fees", sales: "Billing", inventory: "Medical inventory", employees: "Staff" },
  },
  Gym: {
    title: "Gym / Fitness Center",
    group: "Fitness",
    description: "Members, plans, renewals, trainers and expenses",
    modules: ["customers", "memberships", "attendance", "products", "sales", "expenses", "employees", "reports"],
    labels: { customers: "Members", products: "Services & fees", sales: "Payments", employees: "Trainers & staff" },
  },
  Supermarket: {
    title: "Supermarket",
    group: "Retail",
    description: "Billing, stock, expenses and staff for a large shop",
    modules: ["products", "sales", "inventory", "expiry", "suppliers", "customers", "expenses", "employees", "reports"],
    labels: { products: "Products", sales: "Billing" },
  },
  "Grocery store": {
    title: "Grocery Store",
    group: "Retail",
    description: "Daily essentials, stock and order planning",
    modules: ["products", "inventory", "sales", "suppliers", "customers", "expenses", "employees", "reports"],
    labels: { products: "Products" },
  },
  Pharmacy: {
    title: "Pharmacy",
    group: "Healthcare",
    description: "Medicine stock, billing and order planning",
    modules: ["products", "inventory", "expiry", "sales", "customers", "suppliers", "expenses", "employees", "reports"],
    labels: { products: "Medicines", inventory: "Medicine stock", sales: "Billing" },
  },
  Restaurant: {
    title: "Restaurant / Food Business",
    group: "Food",
    description: "Table orders, billing, stock and food expenses",
    modules: ["orders", "kitchen", "products", "sales", "inventory", "suppliers", "customers", "expenses", "employees", "reports"],
    labels: { products: "Menu", sales: "Billing", employees: "Staff" },
  },
  Other: {
    title: "Other Business",
    group: "General",
    description: "Sales, stock, expenses and staff for any business",
    modules: ["products", "inventory", "sales", "customers", "suppliers", "expenses", "employees", "reports"],
  },
};

const TYPE_NAMES = Object.keys(BUSINESS_TYPES);

// The finished modules an owner may switch on or off
const OPTIONAL = Object.keys(MODULES).filter((id) => MODULES[id].ready && !MODULES[id].required);

// The business's own choices, laid over the usual set for its type
function modulesFor({ type, moduleChoices = {} }) {
  const { modules, labels = {} } = BUSINESS_TYPES[type];
  const chosen = Object.keys(MODULES).filter((id) => moduleChoices?.[id] ?? modules.includes(id));
  const place = (id) => (modules.includes(id) ? modules.indexOf(id) : modules.length - 1.5); // extras go before Reports
  return chosen
    .sort((a, b) => place(a) - place(b))
    .map((id) => ({ id, label: labels[id] || MODULES[id].label, ready: Boolean(MODULES[id].ready) }));
}

const hasModule = (business, id) => modulesFor(business).some((module) => module.id === id && module.ready);

// Plans belong to people, so they need the customer list too.
const sellsPlans = (business) => hasModule(business, "memberships") && hasModule(business, "customers");

const takesAppointments = (business) => hasModule(business, "appointments") && hasModule(business, "customers");

const describeTypes = () =>
  TYPE_NAMES.map((name) => {
    const { title, group, description } = BUSINESS_TYPES[name];
    return { name, title, group, description, modules: modulesFor({ type: name }) };
  });

module.exports = { TYPE_NAMES, OPTIONAL, MODULES, modulesFor, hasModule, sellsPlans, takesAppointments, describeTypes };
