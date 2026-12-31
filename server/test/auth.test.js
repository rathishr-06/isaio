// Real requests against the whole app, in its own database. Your real data is never touched.
const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const app = require("../src/app");
const Business = require("../src/models/Business");
const Product = require("../src/models/Product");
const Session = require("../src/models/Session");
const User = require("../src/models/User");

let server;
let base;
const PASSWORD = "correct horse battery";

// A browser: keeps its own cookie.
function browser() {
  let cookie = "";
  const send = async (method, path, body, headers = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: { ...(body && { "Content-Type": "application/json" }), ...(cookie && { cookie }), ...headers },
      body: body && JSON.stringify(body),
    });
    const set = response.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    const text = await response.text();
    const json = text.startsWith('{"success"') ? JSON.parse(text) : null;
    return { status: response.status, data: json?.data, message: json?.message, text, set };
  };
  return {
    get: (path) => send("GET", path),
    post: (path, body, headers) => send("POST", path, body || {}, headers),
    put: (path, body) => send("PUT", path, body),
    patch: (path, body) => send("PATCH", path, body),
    get cookie() {
      return cookie;
    },
  };
}

const newOwner = async (login, businessName = "Test Shop", businessType = "Retail shop") => {
  const owner = browser();
  const result = await owner.post("/auth/signup", { name: "Owner", login, password: PASSWORD, businessName, businessType });
  assert.equal(result.status, 201, result.message);
  return owner;
};

// Adds a login, signs in with the starter password and sets a new one.
const join = async (owner, details) => {
  const added = await owner.post("/users", details);
  assert.equal(added.status, 200, added.message);
  const person = browser();
  assert.equal((await person.post("/auth/signin", { login: details.login, password: added.data.starterPassword })).status, 200);
  const changed = await person.post("/auth/password", { currentPassword: added.data.starterPassword, newPassword: PASSWORD });
  assert.equal(changed.status, 200, changed.message);
  return Object.assign(person, { id: added.data._id });
};

const addProduct = async (who, name = "Protein bar", extra = {}) =>
  (await who.post("/products", { name, category: "Supplements", price: 100, costPrice: 60, quantity: 50, lowStockThreshold: 5, ...extra })).data;
let nextId = 0;
const saleOf = (product, quantity = 1, extra = {}) => ({
  requestId: `auth-test-${nextId++}`,
  items: [{ productId: product._id, quantity }],
  ...extra,
});

test.before(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/isaii_test_auth?replicaSet=rs0", { serverSelectionTimeoutMS: 5000 });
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

test("nothing is readable without signing in", async () => {
  for (const path of ["/products", "/sales", "/sales/summary", "/inventory/movements", "/employees", "/expenses/summary", "/metrics", "/metrics/dashboard", "/planner", "/planner/simulate", "/business", "/users", "/ai/status"]) {
    assert.equal((await browser().get(path)).status, 401, path);
  }
  assert.equal((await browser().post("/ai/ask", { question: "revenue" })).status, 401);
  assert.equal((await browser().get("/health")).status, 200);
});

test("the first account takes over the business and records saved before logins existed", async () => {
  const { insertedId } = await mongoose.connection.collection("businesses").insertOne({ key: "main", name: "Old Gym", type: "Gym" });
  await mongoose.connection.collection("products").insertOne({ name: "Milk", category: "Dairy", price: 50, quantity: 25, lowStockThreshold: 10 });

  const before = await browser().get("/auth/session");
  assert.equal(before.data.firstTime, true);

  const owner = await newOwner("first@example.com", "New Name Gym");
  assert.deepEqual((await owner.get("/products")).data.map((p) => p.name), ["Milk"]);
  assert.equal(await Business.countDocuments(), 1);
  assert.equal((await Business.findById(insertedId)).name, "New Name Gym");

  // The next business starts empty.
  const other = await newOwner("second@example.com", "Other shop");
  assert.deepEqual((await other.get("/products")).data, []);
  assert.equal((await browser().get("/auth/session")).data.firstTime, false);
});

test("one business can never see or change another's records", async () => {
  const a = await newOwner("a@example.com", "A");
  const b = await newOwner("b@example.com", "B");
  const product = await addProduct(a);
  const employee = (await a.post("/employees", { name: "Priya", role: "Trainer" })).data;
  const expense = (await a.post("/expenses", { title: "Rent", category: "Rent", amount: 500, date: "2026-01-01" })).data;
  const sale = (await a.post("/sales", saleOf(product, 2, { employeeId: employee._id }))).data;
  const login = (await a.post("/users", { login: "m@example.com", role: "manager", name: "Mani" })).data;

  assert.deepEqual((await b.get("/products")).data, []);
  assert.deepEqual((await b.get("/sales")).data, []);
  assert.deepEqual((await b.get("/employees?period=all")).data.staff, []);
  assert.equal((await b.get("/employees?period=all")).data.unassigned.sales, 0);
  assert.deepEqual((await b.get("/expenses?month=2026-01")).data, []);
  assert.deepEqual((await b.get("/inventory/movements")).data, []);
  const metrics = (await b.get("/metrics")).data;
  assert.deepEqual([metrics.totals.products, metrics.sales.month.revenue, metrics.profit.revenue], [0, 0, 0]);
  assert.equal((await b.get("/users")).data.length, 1);

  assert.equal((await b.patch(`/products/${product._id}/cost`, { costPrice: 1 })).status, 404);
  assert.equal((await b.patch(`/products/${product._id}/price`, { price: 1 })).status, 404);
  assert.equal((await b.get(`/planner/what-if?product=${product._id}&price=1`)).status, 404);
  assert.equal((await b.patch(`/inventory/${product._id}/stock`, { operation: "add", quantity: 5 })).status, 404);
  assert.equal((await b.post("/sales", saleOf(product))).status, 404);
  assert.equal((await b.post(`/sales/${sale._id}/cancel`)).status, 404);
  assert.equal((await b.put(`/employees/${employee._id}`, { name: "X", role: "X" })).status, 404);
  assert.equal((await b.put(`/expenses/${expense._id}`, { title: "X", category: "Rent", amount: 1, date: "2026-01-01" })).status, 404);
  assert.equal((await b.patch(`/users/${login._id}`, { active: false })).status, 404);
  assert.equal((await b.post(`/users/${login._id}/reset`)).status, 404);
  assert.equal((await b.post("/users", { login: "z@example.com", role: "staff", employeeId: employee._id })).status, 400);

  // The AI only knows the business of the person asking.
  assert.match((await a.post("/ai/ask", { question: "how many products" })).text, /Protein bar/);
  assert.doesNotMatch((await b.post("/ai/ask", { question: "how many products" })).text, /Protein bar/);

  // Naming another business in the request changes nothing.
  const businessA = await Business.findOne({ name: "A" });
  await addProduct(b, "Planted", { business: businessA._id });
  assert.deepEqual((await a.get("/products")).data.map((p) => p.name), ["Protein bar"]);
});

test("records can't be read outside a signed-in business", async () => {
  await assert.rejects(async () => await Product.find(), /no business/);
  await assert.rejects(async () => await Product.aggregate([{ $match: {} }]), /no business/);
  await assert.rejects(async () => await Product.estimatedDocumentCount(), /Not available/);
});

test("staff can sell and check prices, and nothing more", async () => {
  const owner = await newOwner("owner@example.com");
  const product = await addProduct(owner);
  const priya = (await owner.post("/employees", { name: "Priya", role: "Trainer" })).data;
  const ravi = (await owner.post("/employees", { name: "Ravi", role: "Trainer" })).data;
  await owner.post("/sales", saleOf(product, 5, { employeeId: ravi._id }));
  const staff = await join(owner, { login: "98765 43210", role: "staff", employeeId: priya._id });

  const listed = (await staff.get("/products")).data[0];
  assert.equal(listed.price, 100);
  assert.equal("costPrice" in listed, false);

  // Recorded under Priya's own name, even if the request names someone else.
  const sold = await staff.post("/sales", saleOf(product, 2, { employeeId: ravi._id }));
  assert.equal(sold.data.employeeName, "Priya");
  assert.doesNotMatch(sold.text, /unitCost/);
  const history = await staff.get("/sales");
  assert.equal(history.data.length, 1);
  assert.doesNotMatch(history.text, /unitCost/);
  assert.deepEqual((await staff.get("/sales/summary")).data, {
    today: { revenue: 200, sales: 1, units: 2 },
    month: { revenue: 200, sales: 1, units: 2 },
  });

  for (const path of ["/metrics", "/metrics/dashboard", "/planner", "/planner/simulate", "/expenses/summary", "/expenses?month=2026-01", "/employees", "/inventory/movements", "/inventory/summary", "/business", "/users", "/ai/status", "/actions"]) {
    assert.equal((await staff.get(path)).status, 403, path);
  }
  assert.equal((await staff.post("/ai/ask", { question: "profit?" })).status, 403);
  assert.equal((await staff.post("/products", { name: "X", category: "X", price: 1, quantity: 1 })).status, 403);
  assert.equal((await staff.patch(`/products/${product._id}/cost`, { costPrice: 1 })).status, 403);
  assert.equal((await staff.patch(`/products/${product._id}/price`, { price: 1 })).status, 403);
  assert.equal((await staff.get(`/planner/what-if?product=${product._id}&price=1`)).status, 403);
  assert.equal((await staff.post(`/sales/${sold.data._id}/cancel`)).status, 403);
});

test("managers run the business but can't change settings or logins", async () => {
  const owner = await newOwner("owner@example.com");
  const manager = await join(owner, { login: "manager@example.com", role: "manager", name: "Mani" });
  const product = await addProduct(manager);
  const sale = (await manager.post("/sales", saleOf(product))).data;
  assert.equal((await manager.post(`/sales/${sale._id}/cancel`)).status, 200);
  for (const path of ["/metrics", "/metrics/dashboard", "/planner", "/planner/simulate", "/expenses/summary", "/employees", "/inventory/movements", "/ai/status", "/actions"]) {
    assert.equal((await manager.get(path)).status, 200, path);
  }
  // A manager can record a delivery, but the owner decides.
  for (const path of ["approve", "reject", "resolve", "000000000000000000000000/cancel"]) {
    assert.equal((await manager.post(`/actions/${path}`, { key: "cost" })).status, 403, path);
  }
  assert.equal((await manager.post("/actions/000000000000000000000000/receive", { value: 1 })).status, 409);
  assert.equal((await owner.post("/actions/approve", { key: "cost" })).status, 409);
  assert.equal((await manager.put("/business", { name: "Mine now", type: "Gym" })).status, 403);
  assert.equal((await manager.get("/users")).status, 403);
  assert.equal((await manager.post("/users", { login: "x@example.com", role: "manager", name: "X" })).status, 403);
  assert.equal((await manager.patch(`/users/${manager.id}`, { role: "owner" })).status, 403);
});

test("role changes and switched-off logins apply at once, and the owner is protected", async () => {
  const owner = await newOwner("owner@example.com");
  const manager = await join(owner, { login: "manager@example.com", role: "manager", name: "Mani" });
  assert.equal((await owner.patch(`/users/${manager.id}`, { role: "staff" })).status, 200);
  assert.equal((await manager.get("/metrics")).status, 403);
  assert.equal((await owner.patch(`/users/${manager.id}`, { role: "owner" })).status, 400);

  assert.equal((await owner.patch(`/users/${manager.id}`, { active: false })).status, 200);
  assert.equal((await manager.get("/products")).status, 401);
  const refused = await browser().post("/auth/signin", { login: "manager@example.com", password: PASSWORD });
  assert.deepEqual([refused.status, /switched off/.test(refused.message)], [403, true]);

  const ownerId = (await owner.get("/users")).data.find((user) => user.role === "owner")._id;
  assert.equal((await owner.patch(`/users/${ownerId}`, { active: false })).status, 404);
  assert.equal((await owner.patch(`/users/${ownerId}`, { role: "staff" })).status, 404);
});

test("marking an employee as left switches off their login", async () => {
  const owner = await newOwner("owner@example.com");
  const priya = (await owner.post("/employees", { name: "Priya", role: "Trainer" })).data;
  const staff = await join(owner, { login: "9876543210", role: "staff", employeeId: priya._id });
  assert.equal((await owner.post("/users", { login: "again@example.com", role: "staff", employeeId: priya._id })).status, 409);
  assert.equal((await owner.patch(`/employees/${priya._id}/active`, { active: false })).data.loginSwitchedOff, true);
  assert.equal((await staff.get("/products")).status, 401);
});

test("a starter password only lets someone choose their own", async () => {
  const owner = await newOwner("owner@example.com");
  const added = (await owner.post("/users", { login: "new@example.com", role: "manager", name: "New" })).data;
  const person = browser();
  const first = await person.post("/auth/signin", { login: "NEW@example.com ", password: added.starterPassword });
  assert.equal(first.data.user.mustChangePassword, true);
  assert.equal((await person.get("/products")).status, 403);
  assert.equal((await person.post("/auth/password", { currentPassword: added.starterPassword, newPassword: "short" })).status, 400);
  assert.equal((await person.post("/auth/password", { currentPassword: added.starterPassword, newPassword: added.starterPassword })).status, 400);
  assert.equal((await person.post("/auth/password", { currentPassword: added.starterPassword, newPassword: PASSWORD })).status, 200);
  assert.equal((await person.get("/products")).status, 200);

  const reset = (await owner.post(`/users/${added._id}/reset`)).data;
  assert.equal((await person.get("/products")).status, 401);
  assert.equal((await browser().post("/auth/signin", { login: "new@example.com", password: PASSWORD })).status, 401);
  assert.equal((await browser().post("/auth/signin", { login: "new@example.com", password: reset.starterPassword })).status, 200);
});

test("changing a password signs out other devices; signing out ends the session", async () => {
  const owner = await newOwner("owner@example.com");
  const phone = browser();
  await phone.post("/auth/signin", { login: "owner@example.com", password: PASSWORD });
  assert.equal((await owner.post("/auth/password", { currentPassword: PASSWORD, newPassword: "another good one" })).status, 200);
  assert.equal((await phone.get("/products")).status, 401);
  assert.equal((await owner.get("/products")).status, 200);

  const old = owner.cookie;
  await owner.post("/auth/signout");
  const replay = await fetch(`${base}/products`, { headers: { cookie: old } });
  assert.equal(replay.status, 401);
});

test("wrong passwords are limited, even many at once, and don't reveal who has an account", async () => {
  await newOwner("locked@example.com");
  const attempt = (login, password) => browser().post("/auth/signin", { login, password });
  const [known, unknown] = [await attempt("locked@example.com", "wrong password"), await attempt("nobody@example.com", "wrong password")];
  assert.deepEqual([known.status, known.message], [unknown.status, unknown.message]);

  const tries = await Promise.all(Array.from({ length: 12 }, () => attempt("locked@example.com", "wrong password")));
  assert.equal(tries.filter((r) => r.status === 401).length, 4);
  assert.equal((await attempt("locked@example.com", PASSWORD)).status, 429);
  assert.equal((await attempt({ $ne: null }, PASSWORD)).status, 401);
});

test("passwords and session tokens are never stored or sent in readable form", async () => {
  const owner = await newOwner("owner@example.com");
  const user = await User.findOne().select("+passwordHash").lean();
  assert.doesNotMatch(JSON.stringify(user), new RegExp(PASSWORD));
  const session = await Session.findOne().lean();
  assert.equal(owner.cookie.includes(session.tokenHash), false);
  assert.doesNotMatch((await owner.get("/users")).text, /passwordHash/);
  const signIn = await browser().post("/auth/signin", { login: "owner@example.com", password: PASSWORD });
  assert.match(signIn.set, /HttpOnly/);
  assert.match(signIn.set, /SameSite=Strict/);
});

test("other websites can't make changes, and sign-up checks its details", async () => {
  const owner = await newOwner("owner@example.com");
  assert.equal((await owner.post("/products", { name: "X", category: "X", price: 1, quantity: 1 }, { origin: "http://evil.example" })).status, 403);
  const valid = { name: "A", login: "new@example.com", password: PASSWORD, businessName: "B", businessType: "Gym" };
  for (const change of [{ name: "" }, { login: "12345" }, { password: "short" }, { businessName: " " }, { businessType: "Bank" }]) {
    assert.equal((await browser().post("/auth/signup", { ...valid, ...change })).status, 400, JSON.stringify(change));
  }
  assert.equal((await browser().post("/auth/signup", { ...valid, login: "OWNER@example.com" })).status, 409);
  assert.equal(await Business.countDocuments(), 1);
});
