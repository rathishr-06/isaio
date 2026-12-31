const test = require("node:test");
const assert = require("node:assert/strict");
const { buildForecast, buildWhatIf, buildPlan } = require("../src/services/plannerService");
const { understand, analyse } = require("../src/services/questionService");
const { buildProfit } = require("../src/services/profitService");

const now = new Date("2026-12-30T12:00:00+05:30");
const old = new Date("2026-01-01T12:00:00+05:30");
const product = (id, extra) => ({ _id: id, name: id, category: "Dairy", price: 50, costPrice: 42, quantity: 12, lowStockThreshold: 10, createdAt: old, ...extra });
const row = (id, units, orders = 10) => ({ productId: id, name: id, category: "Dairy", units, orders, revenue: units * 50, cost: units * 42, profit: units * 8 });
const salesOf = (...rows) => ({ label: "Last 30 days", revenue: rows.reduce((s, r) => s + r.revenue, 0), sales: rows.length, units: 0, byProduct: rows });
const none = { label: "last month", total: 0, count: 0, byCategory: [], largest: [] };

test("forecast uses the recent selling speed", () => {
  const { items, orderCost } = buildForecast([product("Milk")], salesOf(row("Milk", 120)), 14, now);
  const [milk] = items;
  assert.deepEqual([milk.perDay, milk.daysLeft, milk.runsOutOn, milk.status], [4, 3, "2027-01-02", "soon"]);
  assert.equal(milk.order, 54); // 4 a day x 14 days + 10 kept as the low-stock limit - 12 in stock
  assert.equal(orderCost, 54 * 42);
  assert.equal(milk.atRisk, 800); // 28 wanted in a week, 12 available, at 50 each
});

test("a new product is measured over the days it has been on sale", () => {
  const recent = product("New", { createdAt: new Date("2026-12-21T12:00:00+05:30") });
  assert.equal(buildForecast([recent], salesOf(row("New", 40)), 14, now).items[0].perDay, 4); // 10 days, not 30
});

test("no forecast is made from too little history, and services are left out", () => {
  const { items } = buildForecast(
    [
      product("Two sales"),
      product("Three days old", { createdAt: new Date("2026-12-28T12:00:00+05:30") }),
      product("Unsold empty", { quantity: 0 }),
      product("Membership", { type: "service", quantity: 0 }),
    ],
    salesOf(row("Two sales", 50, 2), row("Three days old", 30, 9)),
    14,
    now,
  );
  assert.deepEqual(items.map((i) => [i.name, i.status, i.order]), [
    ["Unsold empty", "out", null],
    ["Three days old", "unknown", null],
    ["Two sales", "unknown", null],
  ]);
});

test("what-if shows how many sales can be lost or are needed", () => {
  const sales = salesOf(row("Milk", 100));
  const up = buildWhatIf(product("Milk"), sales, 52, 0, now);
  assert.deepEqual([up.profit, up.newProfit, up.difference, up.breakEvenUnits], [800, 1000, 200, 80]);
  const down = buildWhatIf(product("Milk"), sales, 47, 0, now);
  assert.deepEqual([down.newProfit, down.breakEvenUnits], [500, 160]);
  assert.equal(buildWhatIf(product("Milk"), sales, 52, -20, now).difference, 0); // exactly at break-even
  assert.equal(buildWhatIf(product("Milk"), sales, 42, 0, now).breakEvenUnits, null);
  // Break-even really is the smallest number that is enough.
  for (const price of [50.35, 51.7, 53.33, 49.9, 44.1]) {
    const r = buildWhatIf(product("Milk"), sales, price, 0, now);
    assert.ok(r.breakEvenUnits * r.newMargin >= r.profit - 0.05, String(price));
    assert.ok((r.breakEvenUnits - 1) * r.newMargin < r.profit, String(price));
  }
  assert.equal(buildWhatIf(product("Milk", { costPrice: null }), sales, 52, 0, now).status, "noCost");
  assert.equal(buildWhatIf(product("Milk"), salesOf(), 52, 0, now).status, "noSales");
});

test("the plan puts money being lost first and stays short", () => {
  const products = [
    product("Milk"),
    product("Oil", { price: 40 }),
    product("Shirt", { quantity: 30, costPrice: 300, price: 500 }),
    product("Soap", { quantity: 4 }),
  ];
  const sales = salesOf(row("Milk", 120), row("Oil", 20), row("Soap", 2, 1));
  const expense = (label, total) => ({ label, total, count: 1, byCategory: [{ category: "Electricity", total, count: 1 }], largest: [] });
  const args = {
    products,
    forecast: buildForecast(products, sales, 14, now),
    sales,
    monthSales: { ...sales, revenue: 700 },
    previousSales: { ...sales, label: "last month", revenue: 1000 },
    monthExpenses: expense("This month", 1400),
    previousExpenses: expense("last month", 1000),
    profit: buildProfit(sales, none),
  };
  const plan = buildPlan(args);
  assert.deepEqual(plan.map((a) => [a.id, a.amount]), [["order", 800], ["expense", 400], ["belowCost", 40], ["idle", 9000], ["revenue", 300]]);

  const steady = { ...args, products: [], forecast: buildForecast([], sales), monthSales: args.previousSales, monthExpenses: none, previousExpenses: none };
  assert.deepEqual(buildPlan(steady), []);
});

test("the assistant reads price changes, sizes and forecasts correctly", () => {
  const items = [product("Milk 1 L"), product("Basmati Rice 5 kg", { price: 640, costPrice: 560 }), product("Yoga", { type: "service", quantity: 0 })];
  const sales = salesOf(row("Milk 1 L", 100));
  const priceIn = (question) => {
    const understood = understand(question, items);
    assert.equal(understood.intent, "whatIf", question);
    return understood.newPrice(understood.products[0].price);
  };
  assert.equal(priceIn("What if I increase the Milk 1 L price by 5?"), 55);
  assert.equal(priceIn("reduce rice 5 kg by ₹20, what is the profit?"), 620);
  assert.equal(priceIn("What if I raise milk by 10%?"), 55);
  assert.equal(priceIn("what if the milk price is changed to 45?"), 45);
  assert.equal(priceIn("reduce the price of milk by ₹500"), 0);

  const ask = (question, advice) => analyse(understand(question, items), {}, items, sales, none, null, null, null, advice).answer;
  assert.match(
    ask("profit if I raise milk by ₹2?", [buildWhatIf(items[0], sales, 52, 0, now)]),
    /from ₹50 to ₹52.*\n- Now: 100 units sold, ₹800 gross profit\n- Same sales at the new price: ₹1,000 gross profit\n- You can lose up to 20 of 100 sales/,
  );
  const advice = { plan: [], forecast: buildForecast(items, sales, 14, now) };
  assert.match(ask("when will milk run out?", advice), /^Milk 1 L: 12 left, sells about 3\.3 a day\. It lasts about 3 days, order 45, about ₹1,890\.$/);
  assert.match(ask("when will yoga run out?", advice), /is a service/);
  assert.match(ask("what should I do today?", advice), /Nothing needs urgent attention/);
});
