const test = require("node:test");
const assert = require("node:assert/strict");
const { buildIdeas, pickIdeas } = require("../src/services/ideasService");
const { buildForecast } = require("../src/services/plannerService");
const { understand } = require("../src/services/questionService");
const { checkExplanation, isGrounded } = require("../src/services/localModelService");

const now = new Date("2026-12-30T12:00:00+05:30");
const old = new Date("2026-01-01T12:00:00+05:30");
const item = (id, price, costPrice, quantity, extra) => ({ _id: id, name: id, category: "Shop", price, costPrice, quantity, lowStockThreshold: 10, createdAt: old, ...extra });
const row = (p, units, orders) => ({ productId: p._id, name: p.name, category: p.category, units, orders, revenue: units * p.price, cost: units * (p.costPrice || 0), profit: p.costPrice == null ? null : units * (p.price - p.costPrice) });
const none = { label: "last month", total: 0, byCategory: [] };

const products = [item("Milk", 30, 26, 12), item("Ghee", 310, 325, 400), item("Tea", 145, 114, 500), item("Sugar", 46, 40, 900), item("Bottle", 450, 320, 24), item("Delivery", 30, 0, 0, { type: "service" })];
const [milk, ghee, tea, sugar, , delivery] = products;
const sales = { sales: 400, byProduct: [row(milk, 600, 200), row(ghee, 60, 50), row(tea, 100, 80), row(sugar, 300, 100), row(delivery, 40, 40)] };
const facts = (extra) => ({
  products,
  sales,
  forecast: buildForecast(products, sales, 14, now),
  monthExpenses: { byCategory: [{ category: "Electricity", total: 5200 }, { category: "Other", total: 5000 }] },
  previousExpenses: { label: "last month", byCategory: [{ category: "Electricity", total: 3900 }, { category: "Other", total: 1000 }] },
  leaks: [{ type: "duplicate", title: "Internet", category: "Other", amount: 999, date: "2026-12-26" }],
  pairs: [{ _id: { a: "Tea", b: "Sugar" }, bills: 50 }, { _id: { a: "Milk", b: "Sugar" }, bills: 50 }],
  days: [],
  ...extra,
});
const ideas = buildIdeas(facts(), now);
const find = (type, list = ideas) => list.find((idea) => idea.type === type);

test("each idea carries the figures behind it", () => {
  assert.match(find("order").title, /^Order 278 Milk$/); // 20 a day x 14 + 10 - 12
  assert.equal(find("belowCost").amount, 900); // 15 lost on each of 60
  assert.equal(find("idle").title, "Clear Bottle with an offer");
  assert.equal(find("pair").why, "50 of the 80 bills with Tea also had Sugar."); // Milk and Sugar meet no more than by chance
  assert.equal(find("promote").title, "Suggest Tea to more customers");
  assert.equal(find("rise").amount, 1300);
  assert.equal(ideas.filter((idea) => idea.type === "rise").length, 1); // Other is explained by the double payment
  assert.ok(ideas.every((idea) => idea.why && idea.how && idea.gain && !/undefined|NaN|null/.test(idea.title + idea.why + idea.how + idea.gain)));
});

test("services never get stock ideas, and items running out are never pushed", () => {
  assert.ok(!ideas.some((idea) => ["order", "idle"].includes(idea.type) && idea.products.some((p) => p.productId === "Delivery")));
  const short = [item("Rice", 900, 500, 1), tea, sugar];
  const sold = { sales: 100, byProduct: [row(short[0], 60, 60), row(tea, 60, 60), row(sugar, 60, 60)] };
  const list = buildIdeas(facts({ products: short, sales: sold, forecast: buildForecast(short, sold, 14, now), pairs: [], leaks: [] }), now);
  assert.equal(find("promote", list).products[0].name, "Tea");
});

test("a quiet weekday needs enough history", () => {
  const month = Array.from({ length: 28 }, (_, i) => {
    const day = new Date(Date.UTC(2026, 11, 2 + i));
    return { _id: day.toISOString().slice(0, 10), revenue: day.getUTCDay() === 2 ? 600 : 1000 };
  });
  const quiet = find("quietDay", buildIdeas(facts({ days: month }), now));
  assert.deepEqual([quiet.title, quiet.amount], ["Run an offer on Tuesdays", 400]);
  assert.equal(find("quietDay", buildIdeas(facts({ days: month.slice(0, 13) }), now)), undefined);
  assert.equal(find("quietDay", buildIdeas(facts({ days: month.filter((d) => d.revenue === 1000) }), now)), undefined); // closed on Tuesdays
});

test("a new business gets no invented ideas", () => {
  const fresh = { products: [], sales: { sales: 0, byProduct: [] }, forecast: { cover: 14, items: [] }, monthExpenses: none, previousExpenses: none, leaks: [], pairs: [], days: [] };
  assert.deepEqual(buildIdeas(fresh, now), []);
});

test("only ideas that fit the question are picked", () => {
  const types = (question) => pickIdeas(ideas, understand(question, products)).map((idea) => idea.type);
  assert.deepEqual(types("How can I improve my business?"), ["order", "duplicate", "belowCost"]);
  assert.deepEqual(types("How can I reduce my expenses?"), ["duplicate", "rise"]);
  assert.deepEqual(types("How can I reduce the electricity bill?"), ["rise"]);
  assert.deepEqual(types("how can I reduce my rent?"), []);
  assert.deepEqual(types("how can I increase sales?"), ["order", "idle", "pair"]);
  assert.deepEqual(types("How can I get more customers?"), ["idle", "pair", "promote"]);
  assert.deepEqual(types("How can I increase ghee sales?"), ["belowCost"]);
  assert.deepEqual(types("which items are not selling?"), ["idle"]);
  assert.equal(understand("how can I improve profit?", products).topic, "profit");
  assert.deepEqual(types("How can I increase tea sales?"), ["pair", "promote"]);
  assert.equal(understand("How can I improve my team?", products).products, undefined);
  for (const question of ["How can I improve my health?", "suggest a good movie", "give me tips for my exam"]) {
    assert.equal(understand(question, products).intent, "unrelated", question);
  }
  for (const question of ["How can I improve my business?", "give me some ideas", "what can I improve? tell me some ideas", "how to beat my competitor? give ideas"]) {
    assert.equal(understand(question, products).intent, "advice", question);
  }
});

test("sentences the ideas don't support are dropped", () => {
  const idea = "Stop selling Ghee at a loss. Selling more only adds to the loss. You pay ₹325 and sell it for ₹310. Price it above ₹325.";
  const fine = (sentence) => isGrounded(sentence, idea, ["Basmati Rice 5 kg", "Milk", "Home delivery"]);
  assert.equal(fine("You lose money every time you sell Ghee below what you pay."), true);
  assert.equal(fine("Selling above ₹325 stops this loss."), true);
  assert.equal(fine("Ghee is good for your health."), false);
  assert.equal(fine("This avoids waste."), false);
  assert.equal(fine("You could save ₹5,000 every month."), false);
  assert.equal(fine("Also keep more Basmati Rice in the shop."), false);
  assert.equal(fine("Increase the stock level for home delivery."), false);
  assert.equal(fine("Use social media posts and influencers to attract young buyers."), false);
});

test("an explanation is shown whole or not at all", () => {
  const facts = "Order 40 Bread. It runs out today. If it runs out, you could miss about ₹900 of sales in a week.";
  assert.equal(checkExplanation("Bread runs out today. Order it now so you don't miss about ₹900. And th", facts), "Bread runs out today. Order it now so you don't miss about ₹900.");
  assert.equal(checkExplanation("Bread is healthy food. You could miss about ₹900.", facts), "");
  assert.equal(checkExplanation("Bread runs out today.", facts), "");
});

test("a deleted item is never suggested", () => {
  const list = buildIdeas(facts({ products: products.filter((product) => product.name !== "Tea") }), now);
  assert.ok(!JSON.stringify(list).includes("Tea"));
});
