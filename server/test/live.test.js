// Checks the settings used on the live site. Runs in its own database.
process.env.NODE_ENV = "production";
process.env.RENDER_EXTERNAL_URL = "https://isaii-test.example";
const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const app = require("../src/app");
const Business = require("../src/models/Business");
const Sale = require("../src/models/Sale");
const User = require("../src/models/User");
const { TYPE_NAMES } = require("../src/config/businessTypes");
const { LOGINS } = require("../scripts/demoData");
const { refreshDemo } = require("../src/services/demoService");

const PASSWORD = "test-demo-pass-1";
const SITE = "https://isaii-test.example";
let server;
let url;

function signIn(password, origin = SITE) {
  return fetch(`${url}/api/auth/signin`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ login: LOGINS[0].login, password }),
  });
}

test.before(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/isaii_live_test?replicaSet=rs0");
  await mongoose.connection.dropDatabase();
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  url = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => {
  server.close();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test("nothing is created without a demo password", async () => {
  assert.equal(await refreshDemo(undefined), false);
  assert.equal(await User.countDocuments(), 0);
});

test("a new, empty database gets the demo, and it is made again only when needed", async () => {
  const today = new Date();
  const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
  assert.equal(await refreshDemo(PASSWORD, today), true);
  assert.equal(await Business.countDocuments({ demo: true }), TYPE_NAMES.length);
  assert.ok((await Sale.collection.countDocuments()) > 1000);

  assert.equal(await refreshDemo(PASSWORD, today), false);
  assert.equal(await refreshDemo("another-pass-2", today), true); // the password changed
  assert.equal(await refreshDemo("another-pass-2", tomorrow), true); // the day changed
  assert.equal(await refreshDemo(PASSWORD, today), true);
  assert.equal(await Business.countDocuments(), TYPE_NAMES.length);
  assert.equal(await User.countDocuments(), LOGINS.length);
});

test("the live site sends its cookie over HTTPS only and refuses other sites", async () => {
  const response = await signIn(PASSWORD);
  assert.equal(response.status, 200);
  const cookie = response.headers.get("set-cookie");
  for (const rule of ["Secure", "HttpOnly", "SameSite=Strict"]) assert.ok(cookie.includes(rule), rule);

  assert.equal((await signIn(PASSWORD, "https://other.example")).status, 403);
  assert.equal((await signIn(PASSWORD, "http://localhost:5173")).status, 403);
  assert.equal((await signIn("wrong-pass-9")).status, 401);
});

test("private data still needs a login", async () => {
  const response = await fetch(`${url}/api/sales`);
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("cache-control"), "no-store");
});
