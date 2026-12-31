// One account with several businesses, checked with real requests in a separate database.
const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const app = require("../src/app");
const Business = require("../src/models/Business");
const Membership = require("../src/models/Membership");
const { addMissingMemberships } = require("../src/services/membershipService");
const { TYPE_NAMES, MODULES, modulesFor } = require("../src/config/businessTypes");
const { hashPassword } = require("../src/utils/password");

let server;
let base;
const PASSWORD = "correct horse battery";

// One browser tab signed in with a cookie. `tab(id)` is another tab of it, working in that business.
function browser(jar = { cookie: "" }, business = "") {
  const send = async (method, path, body) => {
    const response = await fetch(base + path, {
      method,
      headers: { ...(body && { "Content-Type": "application/json" }), ...(jar.cookie && { cookie: jar.cookie }), ...(business && { "X-Business": business }) },
      body: body && JSON.stringify(body),
    });
    const set = response.headers.get("set-cookie");
    if (set) jar.cookie = set.split(";")[0];
    const text = await response.text();
    const json = text.startsWith('{"success"') ? JSON.parse(text) : null;
    return { status: response.status, data: json?.data, message: json?.message, chooseBusiness: json?.chooseBusiness, text, headers: response.headers };
  };
  return {
    send,
    get: (path) => send("GET", path),
    post: (path, body) => send("POST", path, body || {}),
    put: (path, body) => send("PUT", path, body),
    patch: (path, body) => send("PATCH", path, body),
    tab: (id) => browser(jar, id),
  };
}

const signUp = async (login) => {
  const person = browser();
  assert.equal((await person.post("/auth/signup", { name: "Owner", login, password: PASSWORD })).status, 201);
  return person;
};
const addBusiness = async (person, name, type) => {
  const added = await person.post("/businesses", { name, type });
  assert.equal(added.status, 201, added.message);
  return added.data.business;
};
const join = async (tab, details) => {
  const added = await tab.post("/users", details);
  assert.equal(added.status, 200, added.message);
  const person = browser();
  await person.post("/auth/signin", { login: details.login, password: added.data.starterPassword });
  assert.equal((await person.post("/auth/password", { currentPassword: added.data.starterPassword, newPassword: PASSWORD })).status, 200);
  return Object.assign(person, { id: added.data._id });
};
const product = { name: "Soap", category: "Household", price: 100, costPrice: 60, quantity: 50, lowStockThreshold: 5 };
const names = async (tab) => (await tab.get("/products")).data.map((p) => p.name);

test.before(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/isaii_test_businesses?replicaSet=rs0", { serverSelectionTimeoutMS: 5000 });
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((model) => model.init().then(() => model.syncIndexes())));
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
test.beforeEach(() =>
  Promise.all(Object.values(mongoose.models).map((model) => mongoose.connection.collection(model.collection.name).deleteMany({}))),
);
test.after(async () => {
  server.close();
  server.closeAllConnections();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test("a new account chooses a business before anything else opens", async () => {
  const owner = await signUp("new@example.com");
  const session = (await owner.get("/auth/session")).data;
  assert.deepEqual([session.business, session.businesses, session.canAddBusiness], [null, [], true]);
  const refused = await owner.get("/products");
  assert.deepEqual([refused.status, refused.chooseBusiness], [403, true]);
  assert.deepEqual((await owner.get("/businesses")).data.types.map((t) => t.name), TYPE_NAMES);
  assert.equal((await owner.post("/businesses", { name: "X", type: "Bank" })).status, 400);
  assert.equal((await owner.post("/businesses", { name: " ", type: "Gym" })).status, 400);

  const opened = await addBusiness(owner, "Fit Zone", "Gym");
  assert.equal((await owner.get("/products")).status, 200);
  assert.ok(opened.modules.some((m) => m.id === "attendance" && !m.ready));
  const saved = await Business.findById(opened.id).lean();
  assert.deepEqual([saved.currency, saved.timezone, saved.status, Boolean(saved.createdBy)], ["INR", "Asia/Kolkata", "active", true]);
});

test("one owner's businesses never mix, even in two tabs at once", async () => {
  const owner = await signUp("owner@example.com");
  const shop = await addBusiness(owner, "Shop", "Retail shop");
  const pharmacy = await addBusiness(owner, "Pharmacy", "Pharmacy");
  const [a, b] = [owner.tab(shop.id), owner.tab(pharmacy.id)];
  await Promise.all([a.post("/products", { ...product, name: "Shirt" }), b.post("/products", { ...product, name: "Bandage" })]);
  for (let i = 0; i < 5; i += 1) {
    assert.deepEqual(await Promise.all([names(a), names(b)]), [["Shirt"], ["Bandage"]]);
  }
  const shirt = (await a.get("/products")).data[0];
  assert.equal((await b.patch(`/products/${shirt._id}/price`, { price: 1 })).status, 404);
  assert.equal((await b.post("/sales", { requestId: "cross-tab-1", items: [{ productId: shirt._id, quantity: 1 }] })).status, 404);
  assert.match((await a.post("/ai/ask", { question: "how many products" })).text, /Shirt/);
  assert.doesNotMatch((await b.post("/ai/ask", { question: "how many products" })).text, /Shirt/);

  // Without a tab's own choice, the one opened last is used.
  assert.deepEqual(await names(owner), ["Bandage"]);
  assert.equal((await owner.post(`/businesses/${shop.id}/open`)).data.business.name, "Shop");
  assert.deepEqual(await names(owner), ["Shirt"]);
});

test("nobody can open or name a business they don't belong to", async () => {
  const a = await signUp("a@example.com");
  const mine = await addBusiness(a, "A", "Clinic");
  await a.post("/products", { ...product, name: "Private" });
  const b = await signUp("b@example.com");
  await addBusiness(b, "B", "Clinic");

  for (const id of [mine.id, "000000000000000000000000", "nonsense", "$ne"]) {
    assert.equal((await b.post(`/businesses/${id}/open`)).status, 404, id);
    const refused = await b.tab(id).get("/products");
    assert.deepEqual([refused.status, refused.chooseBusiness], [403, true], id);
  }
  assert.equal((await b.tab(mine.id).put("/business", { name: "Taken", type: "Gym" })).status, 403);
  assert.equal((await Business.findById(mine.id)).name, "A");
  assert.equal((await b.get("/businesses")).data.businesses.length, 1);
  assert.equal((await browser().get("/businesses")).status, 401);
});

test("one person can have a different role in each business of the same owner", async () => {
  const owner = await signUp("owner@example.com");
  const [one, two] = [await addBusiness(owner, "One", "Retail shop"), await addBusiness(owner, "Two", "Retail shop")];
  const person = await join(owner.tab(one.id), { login: "mani@example.com", role: "manager", name: "Mani" });
  const added = await owner.tab(two.id).post("/users", { login: "mani@example.com", role: "staff", name: "Mani" });
  assert.deepEqual([added.status, added.data.starterPassword], [200, null]);
  assert.equal((await owner.tab(two.id).post("/users", { login: "mani@example.com", role: "staff", name: "Mani" })).status, 409);

  assert.equal((await person.tab(one.id).get("/metrics")).status, 200);
  assert.equal((await person.tab(two.id).get("/metrics")).status, 403);
  assert.equal((await person.tab(two.id).get("/products")).status, 200);

  // Switching off one leaves the other.
  assert.equal((await owner.tab(one.id).patch(`/users/${person.id}`, { active: false })).status, 200);
  await person.post("/auth/signin", { login: "mani@example.com", password: PASSWORD });
  assert.equal((await person.tab(one.id).get("/products")).status, 403);
  assert.equal((await person.tab(two.id).get("/products")).status, 200);
  assert.equal((await owner.tab(two.id).patch(`/users/${person.id}`, { active: false })).status, 200);
  assert.equal((await person.tab(two.id).get("/products")).status, 401);
  assert.equal((await person.post("/auth/signin", { login: "mani@example.com", password: PASSWORD })).status, 403);
});

test("an owner can't take over a login from another business, and workplace logins can't start businesses", async () => {
  const a = await signUp("a@example.com");
  await addBusiness(a, "A", "Gym");
  const staff = await join(a, { login: "staff@example.com", role: "staff", name: "Sam" });
  const b = await signUp("b@example.com");
  const other = await addBusiness(b, "B", "Gym");
  for (const login of ["a@example.com", "staff@example.com"]) {
    assert.equal((await b.post("/users", { login, role: "staff", name: "X" })).status, 409, login);
  }
  assert.equal((await staff.post("/businesses", { name: "Mine", type: "Gym" })).status, 403);

  // If someone does work for two owners, neither can reset the password that opens both.
  await Membership.create({ user: staff.id, business: other.id, role: "manager" });
  assert.equal((await a.post(`/users/${staff.id}/reset`)).status, 403);
  assert.equal((await b.post(`/users/${staff.id}/reset`)).status, 403);
});

test("a module that is switched off is refused by the server, and its records stay", async () => {
  const owner = await signUp("owner@example.com");
  const gym = await addBusiness(owner, "Gym", "Gym");
  const has = (data, id) => data.business.modules.some((m) => m.id === id);
  assert.equal(gym.modules.find((m) => m.id === "sales").label, "Payments");
  assert.equal((await owner.get("/inventory/movements")).status, 403);

  assert.equal(has((await owner.patch("/business/modules", { id: "inventory", on: true })).data, "inventory"), true);
  assert.equal((await owner.get("/inventory/movements")).status, 200);
  await owner.post("/expenses", { title: "Rent", category: "Rent", amount: 500, date: "2026-01-01" });
  assert.equal((await owner.patch("/business/modules", { id: "expenses", on: false })).status, 200);
  assert.equal((await owner.get("/expenses?month=2026-01")).status, 403);
  await owner.patch("/business/modules", { id: "expenses", on: true });
  assert.equal((await owner.get("/expenses?month=2026-01")).data.length, 1);

  for (const body of [{ id: "sales", on: false }, { id: "patients", on: true }, { id: "__proto__", on: true }, { id: "inventory", on: "yes" }]) {
    assert.equal((await owner.patch("/business/modules", body)).status, 400, JSON.stringify(body));
  }
  // A new type brings its own modules.
  assert.equal(has((await owner.put("/business", { name: "Gym", type: "Pharmacy" })).data, "expiry"), true);
});

test("logins made before businesses could be shared keep working", async () => {
  const [business, other] = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
  await mongoose.connection.collection("businesses").insertMany([{ _id: business, name: "Old", type: "Gym" }, { _id: other, name: "Other", type: "Gym" }]);
  const passwordHash = await hashPassword(PASSWORD);
  const old = (login, role, active, where = business) => ({ login, name: role, passwordHash, business: where, role, active, employee: null });
  await mongoose.connection.collection("users").insertMany([old("o@example.com", "owner", true), old("s@example.com", "staff", true), old("off@example.com", "manager", false), old("z@example.com", "owner", true, other)]);
  await addMissingMemberships();
  await addMissingMemberships();
  assert.equal(await Membership.countDocuments(), 4);

  const person = browser();
  const signedIn = await person.post("/auth/signin", { login: "o@example.com", password: PASSWORD });
  assert.deepEqual([signedIn.status, signedIn.data.businesses.map((b) => b.name)], [200, ["Old"]]);
  assert.equal((await person.post(`/businesses/${business}/open`)).data.user.role, "owner");
  assert.equal((await person.post(`/businesses/${other}/open`)).status, 404);
  const staff = browser();
  assert.equal((await staff.post("/auth/signin", { login: "s@example.com", password: PASSWORD })).data.business.name, "Old");
  assert.equal((await staff.get("/metrics")).status, 403);
  assert.equal((await browser().post("/auth/signin", { login: "off@example.com", password: PASSWORD })).status, 403);

  // Changes made since are not undone by the next start.
  await Membership.updateOne({ role: "staff" }, { role: "manager" });
  await addMissingMemberships();
  assert.equal(await Membership.countDocuments({ role: "manager" }), 2);
});

test("every type is complete, and only finished modules count as ready", () => {
  for (const type of TYPE_NAMES) {
    const modules = modulesFor({ type });
    for (const id of ["products", "sales"]) assert.ok(modules.some((m) => m.id === id && m.ready), `${type} ${id}`);
    for (const { id, label } of modules) assert.ok(MODULES[id] && label, `${type} ${id}`);
    assert.equal(modules.at(-1).id, "reports");
  }
  const ids = (type) => modulesFor({ type }).map((m) => m.id);
  assert.equal(ids("Retail shop").includes("appointments"), false);
  assert.equal(ids("Restaurant").includes("memberships"), false);
});

test("medical questions are refused, and answers carry safe headers and a limit", async () => {
  const owner = await signUp("owner@example.com");
  await addBusiness(owner, "Care", "Pharmacy");
  const reply = await owner.post("/ai/ask", { question: "What dosage of paracetamol for a child?" });
  assert.match(reply.text, /doctor or pharmacist/);
  assert.equal(reply.headers.get("x-content-type-options"), "nosniff");
  assert.equal(reply.headers.get("cache-control"), "no-store");
  const many = await Promise.all(Array.from({ length: 25 }, () => owner.post("/ai/ask", { question: "side effects?" })));
  assert.ok(many.some((r) => r.status === 429));
});

test("staff can find and add people while billing, but not see what they bought", async () => {
  const owner = await signUp("owner@example.com");
  const clinic = await addBusiness(owner, "Care", "Clinic");
  assert.equal(clinic.modules.find((m) => m.id === "customers").label, "Patients");
  const staff = await join(owner, { login: "staff@example.com", role: "staff", name: "Sam" });
  const added = await staff.post("/customers", { name: "Meena", phone: "9876543210" });
  assert.equal(added.status, 201);
  assert.deepEqual(Object.keys((await staff.get("/customers/pick?search=meena")).data[0]).sort(), ["_id", "name", "phone"]);
  assert.deepEqual((await staff.get("/customers/pick?search=m")).data, []);
  const path = `/customers/${added.data._id}`;
  for (const refused of [await staff.get("/customers"), await staff.get(path), await staff.put(path, { name: "X" }), await staff.send("DELETE", path)]) {
    assert.equal(refused.status, 403);
  }

  // Another business can't reach them, and neither can this one once the module is off.
  const other = await signUp("other@example.com");
  await addBusiness(other, "Other", "Clinic");
  assert.equal((await other.get(path)).status, 404);
  assert.deepEqual((await other.get("/customers/pick?search=meena")).data, []);
  assert.match((await owner.post("/ai/ask", { question: "how many patients do I have?" })).text, /You have 1 patient\./);
  assert.doesNotMatch((await other.post("/ai/ask", { question: "how many patients do I have?" })).text, /You have 1/);
  await owner.patch("/business/modules", { id: "customers", on: false });
  assert.equal((await owner.get("/customers")).status, 403);
  assert.equal((await staff.post("/sales", { requestId: "module-off-1", items: [], customerId: added.data._id })).status, 403);
  assert.match((await owner.post("/ai/ask", { question: "how many patients do I have?" })).text, /switched off/);
});

test("suppliers and orders are for owners and managers of that business only", async () => {
  const owner = await signUp("owner@example.com");
  await addBusiness(owner, "Shop", "Retail shop");
  const staff = await join(owner, { login: "staff@example.com", role: "staff", name: "Sam" });
  const item = (await owner.post("/products", product)).data;
  const supplier = (await owner.post("/suppliers", { name: "Ravi" })).data;
  const items = [{ productId: item._id, quantity: 10, unitCost: 60 }];
  const order = (await owner.post("/suppliers/orders", { requestId: "http-order-1", supplierId: supplier._id, items })).data;
  assert.equal(order.number, 1);
  for (const path of ["/suppliers", "/suppliers/orders"]) assert.equal((await staff.get(path)).status, 403);
  assert.equal((await staff.post(`/suppliers/orders/${order._id}/receive`, { items })).status, 403);

  const other = await signUp("other@example.com");
  await addBusiness(other, "Other", "Retail shop");
  assert.equal((await other.post(`/suppliers/orders/${order._id}/receive`, { items })).status, 404);
  assert.match((await owner.post("/ai/ask", { question: "which orders are pending orders?" })).text, /1 order is waiting to arrive.*PO-1, Ravi: Soap × 10/);
  assert.doesNotMatch((await other.post("/ai/ask", { question: "my suppliers?" })).text, /Ravi/);

  await owner.patch("/business/modules", { id: "expenses", on: false });
  assert.equal((await owner.post(`/suppliers/orders/${order._id}/receive`, { items, addExpense: true })).status, 403);
  assert.equal((await owner.post(`/suppliers/orders/${order._id}/receive`, { items })).status, 200);
  assert.equal((await owner.get("/products")).data[0].quantity, 60);
  await owner.patch("/business/modules", { id: "suppliers", on: false });
  assert.equal((await owner.get("/suppliers")).status, 403);
});

test("reports are for owners and managers, and follow the switched-on modules", async () => {
  const owner = await signUp("owner@example.com");
  await addBusiness(owner, "Shop", "Retail shop");
  const staff = await join(owner, { login: "staff@example.com", role: "staff", name: "Sam" });
  const manager = await join(owner, { login: "manager@example.com", role: "manager", name: "Mani" });
  const range = "?from=2026-08-01&to=2026-08-10";
  for (const kind of ["sales", "profit", "expenses", "purchases"]) {
    assert.equal((await manager.get(`/reports/${kind}${range}`)).status, 200, kind);
    assert.equal((await staff.get(`/reports/${kind}${range}`)).status, 403, kind);
  }
  assert.equal((await owner.get(`/reports/constructor${range}`)).status, 404);
  assert.equal((await owner.get("/reports/sales")).status, 400);
  assert.equal((await owner.get("/reports/sales?from[$gt]=1&to=2026-08-10")).status, 400);
  await owner.patch("/business/modules", { id: "suppliers", on: false });
  assert.equal((await owner.get(`/reports/purchases${range}`)).status, 403);
  await owner.patch("/business/modules", { id: "reports", on: false });
  assert.equal((await owner.get(`/reports/sales${range}`)).status, 403);
});

test("memberships are for owners and managers, and staff can still sell a plan", async () => {
  const owner = await signUp("members@example.com");
  await addBusiness(owner, "Fit", "Gym");
  const staff = await join(owner, { login: "staff@example.com", role: "staff", name: "Sam" });
  const manager = await join(owner, { login: "manager@example.com", role: "manager", name: "Mani" });
  const plan = await owner.post("/memberships/plans", { name: "Monthly", category: "Membership", price: 1500, duration: { count: 1, unit: "month" } });
  assert.equal(plan.status, 201);
  assert.equal((await owner.post("/memberships/plans", { name: "Bad", category: "Membership", price: 1 })).status, 400);
  const member = (await staff.post("/customers", { name: "Arun", phone: "9876543210" })).data;

  assert.equal((await staff.get("/memberships")).status, 403);
  assert.equal((await staff.post("/memberships", { requestId: "http-member-0", customerId: member._id, planId: plan.data._id })).status, 403);
  const sale = { requestId: "http-member-1", items: [{ productId: plan.data._id, quantity: 1 }] };
  assert.equal((await staff.post("/sales", sale)).status, 400); // a plan needs a person
  assert.equal((await staff.post("/sales", { ...sale, customerId: member._id })).status, 201);
  const renewed = await manager.post("/memberships", { requestId: "http-member-2", customerId: member._id, planId: plan.data._id });
  assert.equal(renewed.status, 201);
  const { data } = await manager.get("/memberships");
  assert.deepEqual(data.members.map((m) => [m.name, m.until]), [["Arun", renewed.data.endsOn]]);

  // Without the customer list there is no one to give a plan to.
  await owner.patch("/business/modules", { id: "customers", on: false });
  assert.equal((await owner.get("/memberships")).status, 403);
  assert.equal((await staff.post("/sales", { ...sale, requestId: "http-member-3" })).status, 201);
  const shop = await addBusiness(owner, "Shop", "Retail shop");
  assert.equal((await owner.tab(shop.id).get("/memberships")).status, 403);
});

test("the front desk can handle appointments without seeing more about patients", async () => {
  const owner = await signUp("clinic@example.com");
  await addBusiness(owner, "Care", "Clinic");
  const staff = await join(owner, { login: "staff@example.com", role: "staff", name: "Sam" });
  const patient = (await staff.post("/customers", { name: "Asha", phone: "9876543210" })).data;
  const today = (await staff.get("/appointments")).data.today;
  const booking = { requestId: "http-visit-1", customerId: patient._id, date: today, time: "10:00", minutes: 15 };
  const visit = await staff.post("/appointments", booking);
  assert.equal(visit.status, 201, visit.message);
  assert.equal((await staff.post(`/appointments/${visit.data._id}/status`, { status: "arrived" })).status, 200);
  const fee = (await owner.post("/products", { name: "Consultation", type: "service", category: "Fees", price: 300 })).data;
  assert.equal((await staff.post(`/appointments/${visit.data._id}/bill`, { serviceId: fee._id })).status, 201);
  assert.equal((await staff.get(`/customers/${patient._id}`)).status, 403);

  const answer = (await owner.post("/ai/ask", { question: "how many appointments today?" })).text;
  assert.match(answer, /1 appointment today/);
  assert.doesNotMatch(answer, /Asha/);

  const stranger = await signUp("other@example.com");
  await addBusiness(stranger, "Else", "Clinic");
  assert.equal((await stranger.post(`/appointments/${visit.data._id}/status`, { status: "done" })).status, 404);
  await owner.patch("/business/modules", { id: "customers", on: false });
  assert.equal((await owner.get("/appointments")).status, 403);
  const shop = await addBusiness(owner, "Shop", "Retail shop");
  assert.equal((await owner.tab(shop.id).get("/appointments")).status, 403);
});

test("staff can take and bill table orders, and only managers set up tables", async () => {
  const owner = await signUp("food@example.com");
  await addBusiness(owner, "Mess", "Restaurant");
  const staff = await join(owner, { login: "staff@example.com", role: "staff", name: "Sam" });
  assert.equal((await staff.post("/orders/tables", { names: ["Table 1"] })).status, 403);
  const [table] = (await owner.post("/orders/tables", { names: ["Table 1"] })).data;
  const dish = (await owner.post("/products", { name: "Dosa", type: "service", category: "Food", price: 60 })).data;
  const order = await staff.post("/orders", { requestId: "http-order-9", tableId: table._id });
  assert.equal(order.status, 201);
  assert.equal((await staff.post(`/orders/${order.data._id}/items`, { productId: dish._id, change: 2 })).status, 200);
  assert.equal((await staff.post(`/orders/${order.data._id}/cancel`)).status, 403);
  assert.match((await owner.post("/ai/ask", { question: "how many open orders?" })).text, /1 table is busy out of 1/);
  assert.equal((await owner.send("DELETE", `/orders/tables/${table._id}`)).status, 409);
  const billed = await staff.post(`/orders/${order.data._id}/bill`, { total: 120 });
  assert.deepEqual([billed.status, billed.data.total], [200, 120]);
  assert.equal((await owner.get("/sales")).data[0].total, 120);
  const shop = await addBusiness(owner, "Shop", "Retail shop");
  assert.equal((await owner.tab(shop.id).get("/orders")).status, 403);
});
