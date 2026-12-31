const test = require("node:test");
const assert = require("node:assert/strict");
const { findLeaks, findRisks, buildBriefing, simulate } = require("../src/services/brainService");
const { understand, analyse, briefingLines } = require("../src/services/questionService");

const now = new Date("2026-12-30T12:00:00+05:30");
const spend = (title, amount, date, category = "Other") => ({ title, amount, date, category });

test("leaks: double payments, high bills and small habits are found", () => {
  const tea = Array.from({ length: 10 }, (_, i) => spend("Tea", 60, `2026-12-${String(10 + i * 2).padStart(2, "0")}`));
  const leaks = findLeaks(
    [
      spend("Internet", 999, "2026-12-10"),
      spend("internet ", 999, "2026-12-12"),
      spend("EB bill", 1000, "2026-10-05", "Electricity"),
      spend("EB bill", 1100, "2026-11-05", "Electricity"),
      spend("EB bill", 1700, "2026-12-05", "Electricity"),
      ...tea,
    ],
    now,
  );
  assert.deepEqual(leaks.map((l) => [l.type, l.title.trim(), l.amount]), [["duplicate", "internet", 999], ["high", "EB bill", 650], ["frequent", "Tea", 600]]);
});

test("leaks: normal spending is left alone", () => {
  const rent = ["2026-10-01", "2026-11-01", "2026-12-01"].map((d) => spend("Rent", 15000, d, "Rent"));
  const petrol = ["2026-12-20", "2026-12-22", "2026-12-24", "2026-12-26"].map((d) => spend("Petrol", 200, d, "Transport"));
  const stock = [["2026-10-01", 1000], ["2026-11-01", 1000], ["2026-12-01", 9000]].map(([d, a]) => spend("Milk supplier", a, d, "Stock purchase"));
  const oldDouble = [spend("Sign board", 500, "2026-10-01"), spend("Sign board", 500, "2026-10-02")];
  assert.deepEqual(findLeaks([...rent, ...petrol, ...stock, ...oldDouble], now), []);
  assert.deepEqual(findLeaks([], now), []);
});

const sold = (revenue, sales, byProduct = []) => ({ label: "Last month", revenue, sales, units: sales, byProduct });
const profitOf = (extra) => ({ revenue: 1000, operatingExpenses: 100, complete: true, missingCost: [], netProfit: 200, ...extra });
const facts = (extra) => ({
  products: [{ _id: "a", costPrice: 10, price: 20 }, { _id: "b", costPrice: 10, price: 20 }],
  forecast: {
    items: [
      { productId: "a", name: "Milk", quantity: 5, perDay: 2, status: "soon", daysLeft: 2, days: 30, unitsSold: 60 },
      { productId: "b", name: "Bag", quantity: 15, perDay: null, status: "unknown", days: 30, unitsSold: 0 },
    ],
  },
  sales: sold(1000, 20, [{ name: "Milk", revenue: 800 }]),
  monthSales: sold(850, 20),
  previousSales: { ...sold(1000, 20), label: "last month" },
  profit: profitOf(),
  ...extra,
});
const levels = (risks) => Object.fromEntries(risks.map((r) => [r.id, r.level]));

test("risks are graded from the figures", () => {
  const risks = findRisks(facts(), now);
  assert.deepEqual(levels(risks), { stock: "high", profit: "low", trend: "medium", depend: "high", idle: "high" });
  assert.equal(risks.at(-1).level, "low");
  assert.equal(levels(findRisks(facts({ profit: profitOf({ netProfit: -1 }) }), now)).profit, "high");
  const early = new Date("2026-12-03T12:00:00+05:30");
  const start = levels(findRisks(facts({ profit: profitOf({ netProfit: -1 }) }), early));
  assert.deepEqual([start.profit, start.trend], ["medium", "unknown"]);
});

test("a new business gets no made-up risks", () => {
  const empty = facts({ products: [], forecast: { items: [] }, sales: sold(0, 0), monthSales: sold(0, 0), previousSales: sold(0, 0), profit: profitOf({ revenue: 0, operatingExpenses: 0, netProfit: 0 }) });
  assert.deepEqual(new Set(Object.values(levels(findRisks(empty, now)))), new Set(["unknown"]));
});

test("the briefing compares yesterday with the daily average", () => {
  const base = { today: sold(100, 1), yesterday: sold(300, 3, [{ name: "Milk" }]), spentYesterday: { total: 50 }, sales: sold(2100, 20), risks: [], leaks: [] };
  // 2,000 before today over 10 days is 200 a day
  const briefing = buildBriefing({ ...base, firstSaleAt: new Date("2026-12-20T09:00:00+05:30") }, now);
  assert.equal(briefing.yesterday.change, 50);
  assert.match(briefingLines(briefing)[0], /^Yesterday you sold ₹300 from 3 sales, 50% above your daily average\. Milk sold the most\.$/);
  assert.equal(buildBriefing({ ...base, firstSaleAt: new Date("2026-12-27T09:00:00+05:30") }, now).yesterday.change, null);
  assert.equal(buildBriefing({ ...base, sales: sold(0, 0), firstSaleAt: undefined }, now).yesterday.change, null);
});

test("the simulator changes profit the right way", () => {
  const sales = sold(10000, 50, [{ name: "Milk", revenue: 10000, cost: 6000, profit: 4000 }]);
  const expenses = { total: 3500, byCategory: [{ category: "Rent", total: 2000 }, { category: "Stock purchase", total: 1500 }] };
  const run = (changes) => simulate(sales, expenses, changes);
  assert.deepEqual([run({}).now.net, run({}).then.net, run({}).breakEven], [2000, 2000, 5000]);
  assert.equal(run({ volume: -20 }).then.net, 1200); // 8000 - 4800 - 2000
  assert.equal(run({ price: 10 }).then.net, 3000); // 11000 - 6000 - 2000
  assert.equal(run({ expense: 50 }).then.net, 1000);
  assert.equal(run({ price: 10, volume: -10, expense: 10 }).then.net, 2300); // 9900 - 5400 - 2200
  assert.equal(run({ price: -50 }).breakEven, null);
  assert.equal(simulate(sold(0, 0), expenses, {}).status, "noSales");
  assert.equal(simulate(sold(100, 1, [{ name: "Pen", cost: 0, profit: null }]), expenses, {}).status, "noCost");
});

test("the assistant reads several business changes at once", () => {
  const read = (question) => understand(question, []).changes;
  assert.deepEqual(read("What if prices rise 5% and sales fall 10%?"), { price: 5, volume: -10 });
  assert.deepEqual(read("What if prices go up 5% and sales go down 10%?"), { price: 5, volume: -10 });
  assert.deepEqual(read("what if sales rise 20%?"), { volume: 20 });
  const result = simulate(sold(10000, 50, [{ name: "Milk", cost: 6000, profit: 4000 }]), { total: 2000, byCategory: [] }, { volume: -20 });
  assert.match(analyse(understand("what if sales fall 20%", []), {}, [], {}, {}, {}, null, null, result).answer, /With sales down 20%, using last month:\n- Net profit now: ₹2,000\n- Net profit then: ₹1,200\n- You earn ₹800 less/);
});
