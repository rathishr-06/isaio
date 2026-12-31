// What a customer can and cannot see, checked with real requests in a separate database.
const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const app = require("../src/app");
const Membership = require("../src/models/Membership");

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

test.before(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/isaii_test_customer_logins?replicaSet=rs0", { serverSelectionTimeoutMS: 5000 });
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

const fs = require("node:fs");
const path = require("node:path");
const User = require("../src/models/User");
const Session = require("../src/models/Session");
const Appointment = require("../src/models/Appointment");
const { addDays, dayKey } = require("../src/utils/shopTime");

const TOMORROW = addDays(dayKey(new Date()), 1);
let nextId = 0;
const newId = () => `portal-test-${nextId++}`;

// Adds a customer with a login and signs them in.
async function addPatient(owner, name, login) {
  const customer = (await owner.post("/customers", { name, phone: login })).data;
  const added = await owner.post(`/customers/${customer._id}/login`, { login });
  assert.equal(added.status, 201, added.message);
  const person = browser();
  await person.post("/auth/signin", { login, password: added.data.starterPassword });
  const changed = await person.post("/auth/password", {
    currentPassword: added.data.starterPassword,
    newPassword: PASSWORD,
  });
  assert.equal(changed.status, 200);
  return Object.assign(person, { id: customer._id });
}

const ask = (person, time = "10:30", date = TOMORROW) =>
  person.post("/my/appointments", { requestId: newId(), date, time });

test("customers see their own records and nobody else's", async () => {
  const owner = await signUp("owner@example.com");
  await addBusiness(owner, "Care Clinic", "Clinic");
  const asha = await addPatient(owner, "Asha", "9876500001");
  const balu = await addPatient(owner, "Balu", "9876500002");
  const visit = { name: "Visit", type: "service", category: "Fees", price: 300, costPrice: 50 };
  const service = (await owner.post("/products", visit)).data;
  const sale = { requestId: newId(), customerId: asha.id, items: [{ productId: service._id, quantity: 1 }] };
  assert.equal((await owner.post("/sales", sale)).status, 201);

  const page = (await asha.get("/my")).data;
  assert.deepEqual([page.name, page.bills.length, page.bills[0].total], ["Asha", 1, 300]);
  assert.equal(JSON.stringify(page).includes("ost"), false); // no cost price
  // Naming someone else in the request changes nothing.
  assert.equal((await asha.get(`/my?customer=${balu.id}&customerId=${balu.id}`)).data.name, "Asha");
  assert.deepEqual((await balu.get("/my")).data.bills, []);
});

test("every other route refuses a customer", async () => {
  const owner = await signUp("owner@example.com");
  await addBusiness(owner, "Care Clinic", "Clinic");
  const asha = await addPatient(owner, "Asha", "9876500001");
  const app = fs.readFileSync(path.join(__dirname, "../src/app.js"), "utf8");
  const open = ["/health", "/auth", "/my", "/businesses"];
  const routes = [...app.matchAll(/app\.use\("\/api(\/[\w/]+)"/g)].map((match) => match[1]);
  const closed = routes.filter((route) => !open.includes(route));
  assert.ok(closed.length >= 15);
  for (const route of closed) {
    for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
      const body = method === "GET" ? undefined : {};
      assert.equal((await asha.send(method, route, body)).status, 403, `${method} ${route}`);
    }
  }
  assert.equal((await asha.get(`/customers/${asha.id}`)).status, 403);
  assert.equal((await asha.post("/businesses", { name: "Mine", type: "Gym" })).status, 403);
  assert.deepEqual((await asha.get("/auth/session")).data.business.modules, []);
  assert.equal((await owner.get("/my")).status, 403);
});

test("a request takes no slot until the clinic confirms it", async () => {
  const owner = await signUp("owner@example.com");
  await addBusiness(owner, "Care Clinic", "Clinic");
  const asha = await addPatient(owner, "Asha", "9876500001");
  const balu = await addPatient(owner, "Balu", "9876500002");
  const doctor = (await owner.post("/employees", { name: "Dr Devi", role: "Doctor" })).data;
  const first = (await ask(asha)).data._id;
  const second = (await ask(balu)).data._id;

  const day = (await owner.get(`/appointments?date=${TOMORROW}`)).data;
  assert.deepEqual([day.appointments.length, day.requests.map((r) => r.customer.name)], [0, ["Asha", "Balu"]]);
  assert.equal((await owner.get("/metrics/dashboard")).data.appointments.requests, 2);

  const time = { date: TOMORROW, time: "10:30", minutes: 20, employeeId: doctor._id };
  assert.equal((await owner.put(`/appointments/${first}`, time)).status, 200);
  assert.equal((await owner.put(`/appointments/${second}`, time)).status, 409); // the doctor is busy now
  assert.equal((await owner.post(`/appointments/${second}/status`, { status: "booked" })).status, 409);
  assert.equal((await owner.post(`/appointments/${second}/status`, { status: "cancelled" })).status, 200);

  const [mine] = (await asha.get("/my")).data.appointments;
  assert.deepEqual([mine.status, mine.start, mine.with], ["booked", 630, "Dr Devi"]);
  assert.equal((await balu.get("/my")).data.appointments[0].status, "cancelled");
});

test("requests are checked, limited and can be taken back", async () => {
  const owner = await signUp("owner@example.com");
  await addBusiness(owner, "Care Clinic", "Clinic");
  const asha = await addPatient(owner, "Asha", "9876500001");
  const balu = await addPatient(owner, "Balu", "9876500002");
  assert.equal((await ask(asha, "25:00")).status, 400);
  assert.equal((await ask(asha, "10:00", "2020-01-01")).status, 400);
  assert.equal((await ask(asha, "00:00", dayKey(new Date()))).status, 400); // already past
  assert.equal((await asha.post("/my/appointments", { date: TOMORROW, time: "10:00" })).status, 400);

  const same = { requestId: newId(), date: TOMORROW, time: "09:00" };
  const twice = await Promise.all([asha.post("/my/appointments", same), asha.post("/my/appointments", same)]);
  assert.equal(twice[0].data._id, twice[1].data._id);
  const more = await Promise.all([ask(asha), ask(asha), ask(asha), ask(asha)]);
  assert.deepEqual(more.map((r) => r.status).sort(), [201, 201, 409, 409]);
  assert.equal(await mongoose.connection.collection("appointments").countDocuments(), 3);

  const id = twice[0].data._id;
  assert.equal((await balu.post(`/my/appointments/${id}/withdraw`)).status, 409); // not theirs
  assert.equal((await asha.post(`/my/appointments/${id}/withdraw`)).status, 200);
  assert.equal((await ask(asha)).status, 201);
});

test("only the owner gives, switches off and resets customer logins", async () => {
  const owner = await signUp("owner@example.com");
  await addBusiness(owner, "Care Clinic", "Clinic");
  const asha = await addPatient(owner, "Asha", "9876500001");
  const url = `/customers/${asha.id}/login`;
  assert.equal((await owner.post(url, { login: "9876500009" })).status, 409);
  assert.equal((await owner.get(url)).data.login, "9876500001");
  assert.equal((await owner.get("/users")).data.length, 1); // not among the team

  // A customer can't be turned into staff through the team logins.
  const user = await User.findOne({ login: "9876500001" });
  assert.equal((await owner.patch(`/users/${user._id}`, { role: "manager" })).status, 404);
  assert.equal((await owner.post("/users", { name: "X", login: "x@example.com", role: "customer" })).status, 400);

  const added = (await owner.post("/users", { name: "Mani", login: "mani@example.com", role: "manager" })).data;
  const manager = browser();
  await manager.post("/auth/signin", { login: "mani@example.com", password: added.starterPassword });
  await manager.post("/auth/password", { currentPassword: added.starterPassword, newPassword: PASSWORD });
  assert.equal((await manager.get(`/customers/${asha.id}`)).status, 200);
  for (const attempt of [manager.get(url), manager.post(url, {}), manager.post(`${url}/reset`)]) {
    assert.equal((await attempt).status, 403);
  }

  assert.equal((await owner.patch(url, { active: false })).status, 200);
  assert.equal((await asha.get("/my")).status, 401);
  assert.equal((await owner.patch(url, { active: true })).status, 200);
  const reset = (await owner.post(`${url}/reset`)).data;
  const again = browser();
  assert.equal((await again.post("/auth/signin", { login: "9876500001", password: reset.starterPassword })).status, 200);
  assert.equal((await again.get("/my")).status, 403); // sets their own password first
});

test("deleting a customer removes the login and frees the number", async () => {
  const owner = await signUp("owner@example.com");
  await addBusiness(owner, "Care Clinic", "Clinic");
  const asha = await addPatient(owner, "Asha", "9876500001");
  await ask(asha);
  assert.equal((await owner.send("DELETE", `/customers/${asha.id}`)).status, 200);
  assert.equal((await asha.get("/my")).status, 401);
  assert.equal(await User.countDocuments({ login: "9876500001" }), 0);
  assert.equal(await Membership.countDocuments({ role: "customer" }), 0);
  assert.equal(await Session.countDocuments({}), 1);
  const saved = await mongoose.connection.collection(Appointment.collection.name).findOne({});
  assert.deepEqual([saved.status, saved.customer], ["cancelled", null]);
  await addPatient(owner, "Asha", "9876500001");
});

test("each business shows only what it uses, and nothing from another business", async () => {
  const owner = await signUp("owner@example.com");
  await addBusiness(owner, "Fit Zone", "Gym");
  const member = await addPatient(owner, "Asha", "9876500001");
  const gym = (await member.get("/my")).data;
  assert.deepEqual([gym.plans, gym.appointments], [[], null]);
  assert.equal((await ask(member)).status, 403); // a gym takes no appointments

  const other = await signUp("other@example.com");
  await addBusiness(other, "Other Shop", "Retail shop");
  assert.equal((await other.get(`/customers/${member.id}/login`)).status, 404);
  assert.equal((await other.post(`/customers/${member.id}/login`, { login: "9876500003" })).status, 404);
  assert.equal((await owner.patch("/business/modules", { id: "customers", on: false })).status, 200);
  assert.equal((await member.get("/my")).status, 403);
});
