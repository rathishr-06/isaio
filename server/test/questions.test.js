const test = require("node:test");
const assert = require("node:assert/strict");
const { understand, analyse } = require("../src/services/questionService");
const { buildProfit } = require("../src/services/profitService");
const { isGrounded } = require("../src/services/localModelService");

const products = [
  { _id: "a", name: "Laptop", category: "Electronics", price: 2000, quantity: 8, lowStockThreshold: 10 },
  { _id: "b", name: "Milk", category: "Dairy", price: 50, quantity: 25, lowStockThreshold: 10 },
];
const sales = {
  label: "This month",
  revenue: 4000,
  sales: 1,
  units: 2,
  byProduct: [{ productId: "a", name: "Laptop", category: "Electronics", units: 2, revenue: 4000, cost: 3000, profit: 1000 }],
};
const expenses = {
  label: "This month",
  total: 21500,
  count: 3,
  byCategory: [{ category: "Rent", total: 15000, count: 1 }, { category: "Electricity", total: 6500, count: 2 }],
  largest: [{ title: "Shop rent", amount: 15000 }, { title: "EB bill", amount: 4000 }],
};
const profit = buildProfit(sales, expenses);
const metrics = {
  profit,
  expenses: { today: { total: 0, count: 0 }, month: expenses },
  sales: { today: { revenue: 0, sales: 0, units: 0 }, month: sales, topProducts: sales.byProduct },
  totals: { services: 0, products: 2, units: 33, stockValue: 17250, healthy: 1, low: 1, out: 0 },
  categories: [
    { category: "Electronics", products: 1, units: 8, stockValue: 16000 },
    { category: "Dairy", products: 1, units: 25, stockValue: 1250 },
  ],
  attention: [{ name: "Laptop", quantity: 8, threshold: 10 }],
  topByStockValue: [{ name: "Laptop", stockValue: 16000 }, { name: "Milk", stockValue: 1250 }],
};

const CASES = [
  ["Which products should I restock?", "restock"],
  ["How many laptops are left?", "product"],
  ["What is my monthly revenue?", "sales", "month"],
  ["sales in March 2024", "sales", "unsupported"],
  ["What are my top revenue products?", "topSellers"],
  ["Which product sells the most?", "topSellers"],
  ["dairy sales this month", "categorySales", "month"],
  ["Which product gives the most profit?", "topProfit"],
  ["What is my profit this month?", "profit", "month"],
  ["how is my gym doing", "overview"],
  ["how many members do I have?", "customers"],
  ["How is the business performing compared to the previous month?", "compareMonths"],
  ["What operational activities require immediate attention?", "attention"],
  ["Which expenses can be reduced?", "expenses"],
  ["Give me my daily business briefing", "briefing"],
  ["Is money leaking anywhere?", "leaks"],
  ["What are the risks in my business?", "risks"],
  ["What could go wrong with my shop?", "risks"],
  ["What if sales fall 20%?", "simulate"],
  ["What if I raise all prices by 5%?", "simulate"],
  ["How can I increase sales by 20%?", "advice"],
  ["What should I do today?", "attention"],
  ["When will milk run out?", "forecast"],
  ["How many should I order?", "forecast"],
  ["What if I raise the milk price by 5?", "whatIf"],
  ["reduce laptop price to 1,900", "whatIf"],
  ["increase milk stock by 20", "product"],
  ["How can I increase milk sales?", "product"],
  ["What are my major expenses?", "expenses"],
  ["How much did I spend this month?", "expenses", "month"],
  ["give me marketing ideas", "advice"],
  ["How can I get more customers?", "advice"],
  ["how many customers do I have?", "customers"],
  ["whose membership ends this week?", "memberships"],
  ["how many active members?", "memberships"],
  ["renewals due", "memberships"],
  ["how many appointments today?", "appointments"],
  ["which supplier do I buy from most?", "suppliers"],
  ["which orders are waiting?", "suppliers"],
  ["has my order arrived?", "suppliers"],
  ["what should I order, and how much?", "forecast"],
  ["which patients came this month", "customers"],
  ["what is the current stock value?", "value"],
  ["how many employees do I have?", "staff"],
  ["How are employees performing?", "staff"],
  ["Who works here?", "staff"],
  ["Who sold the most this month?", "staff", "month"],
  ["How can I increase my sales?", "advice"],
  ["How is my business performing?", "overview"],
  ["What is the cheapest product?", "price"],
  ["What is the highest selling price?", "price"],
  ["What are my most valuable products?", "value"],
  ["Which category holds the most stock value?", "category"],
  ["show dairy products", "categoryDetail"],
  ["How many products do I have?", "count"],
  ["Did I pay a bill twice?", "leaks"],
  ["sales for next month", "sales", "unsupported"],
  ["What if I sell milk for ₹55?", "whatIf"],
  ["What if prices go up 5% and sales go down 10%?", "simulate"],
  ["who is the prime minister?", null],
];

for (const [question, intent, period] of CASES) {
  test(`understands: ${question}`, () => {
    const result = understand(question, products);
    assert.equal(result.intent, intent);
    if (period) assert.equal(result.period, period);
  });
}

test("answers use the exact figures", () => {
  const ask = (question) => analyse(understand(question, products), metrics, products, sales, expenses, profit).answer;
  assert.match(ask("how many laptops do we have?"), /8 units left, threshold 10, low stock\. Price ₹2,000, stock worth ₹16,000/);
  assert.match(ask("Which products should I restock?"), /1 product needs restocking:\n- Laptop: 8 units left/);
  assert.match(ask("How is my business performing?"), /₹17,250[\s\S]*₹16,000, 93% of the total/);
  assert.match(ask("What is my monthly revenue?"), /This month: ₹4,000 revenue from 1 sale, 2 units sold/);
  assert.match(ask("how many laptops were sold?"), /2 units sold for ₹4,000\. 8 units left/);
  assert.match(ask("which items are not selling?"), /1 product with no sales:\n- Milk: 25 units/);
  assert.match(ask("dairy sales"), /Dairy, this month: no sales recorded/);
  assert.match(ask("what is my profit this month?"), /net loss ₹20,500\.\n- Revenue: ₹4,000\n- Cost of items sold: ₹3,000\n- Gross profit: ₹1,000\n- Expenses: ₹21,500/);
  assert.match(ask("laptop profit?"), /₹1,000 gross profit from 2 units/);
  assert.match(ask("What are my major expenses?"), /₹21,500 spent across 3 expenses\.\nBy category:\n- Rent: ₹15,000/);
  assert.match(ask("how much rent?"), /^Rent, this month: /);
});

test("months are compared over the same number of days", () => {
  const { periodRange } = require("../src/utils/shopTime");
  const mid = periodRange("lastMonthSoFar", new Date("2026-12-10T12:00:00+05:30"));
  assert.equal(mid.label, "the first 10 days of last month");
  assert.equal(mid.to.toISOString(), "2026-11-10T18:30:00.000Z");
  const end = periodRange("lastMonthSoFar", new Date("2026-03-31T12:00:00+05:30"));
  assert.equal(end.label, "last month");
  assert.equal(end.to.toISOString(), "2026-02-28T18:30:00.000Z");

  const before = { sales: { ...sales, label: "last month", revenue: 5000, sales: 4 }, expenses: { ...expenses, total: 20000 } };
  const previous = { ...before, profit: buildProfit(before.sales, before.expenses) };
  const { answer } = analyse({ intent: "compareMonths" }, metrics, products, sales, expenses, profit, previous);
  assert.match(answer, /Revenue: ₹4,000, was ₹5,000, down ₹1,000 \(20%\)/);
  assert.match(answer, /Expenses: ₹21,500, was ₹20,000, up ₹1,500 \(8%\)/);
});

test("part of a name is enough, unless the word means something else", () => {
  const items = [
    { _id: "r", name: "Basmati Rice 5 kg", category: "Grocery", price: 640, quantity: 3 },
    { _id: "m", name: "Monthly membership", type: "service", category: "Plans", price: 1500, quantity: 0 },
  ];
  assert.equal(understand("how much rice is there?", items).products[0].name, "Basmati Rice 5 kg");
  assert.equal(understand("how much membership was sold", items).intent, "productSales");
  assert.equal(understand("What is my monthly revenue?", items).intent, "sales");
});

test("a business with only services gets no stock wording", () => {
  const services = [{ _id: "y", name: "Yoga class", type: "service", category: "Classes", price: 500, costPrice: 0, quantity: 0 }];
  const gymMetrics = {
    ...metrics,
    totals: { services: 1, products: 0, units: 0, stockValue: 0, healthy: 0, low: 0, out: 0 },
    categories: [],
    attention: [],
    topByStockValue: [],
  };
  const ask = (question) =>
    analyse(understand(question, services), gymMetrics, services, sales, expenses, profit).answer;
  assert.match(ask("How is my business performing?"), /You offer 1 service\./);
  assert.doesNotMatch(ask("How is my business performing?"), /stock/);
  assert.equal(ask("yoga price?"), "Yoga class (Classes): service. Price ₹500.");
  assert.match(ask("show classes"), /^Classes: 1 service\./);
  assert.match(ask("What is running low?"), /no stocked products/);
  assert.match(ask("which items are not selling?"), /1 item with no sales:\n- Yoga class: service, ₹500/);
});

test("expense totals come without advice unless the owner asks to spend less", () => {
  const suggest = (question) =>
    analyse(understand(question, products), metrics, products, sales, expenses, profit).suggest;
  assert.equal(suggest("How much did I spend this month?"), false);
  assert.equal(suggest("how can I lower my expenses?"), true);
  assert.equal(suggest("Which expenses can be reduced?"), true);
  assert.equal(suggest("How can I reduce my expenses?"), true);
});

test("invented numbers are rejected", () => {
  assert.equal(isGrounded("Restock 8 laptops.", "Restock laptops: 8 units left, worth ₹16,000"), true);
  assert.equal(isGrounded("Worth 16000 in all.", "worth ₹16,000"), true);
  assert.equal(isGrounded("Sales could rise 30%.", "8 units left"), false);
});

test("staff questions use recorded sales and name lookups", () => {
  const person = (id, name, revenue, count, active = true) => ({
    _id: id, name, role: "Cashier", department: "", active, revenue, sales: count, units: count, averageSale: count ? revenue / count : 0,
  });
  const people = [person("p", "Priya Raman", 3000, 2), person("k", "Kumar", 1000, 1, false), person("r", "Ravi", 0, 0)];
  const staff = { label: "This month", staff: people, unassigned: { revenue: 500, sales: 1, units: 1, averageSale: 500 } };
  const ask = (question) => analyse(understand(question, products, people), metrics, products, sales, expenses, profit, undefined, staff);

  const team = ask("How are employees performing?");
  assert.match(team.answer, /- Priya Raman: ₹3,000 from 2 sales, average ₹1,500\n- Kumar \(left\): ₹1,000 from 1 sale/);
  assert.match(team.answer, /No sales recorded: Ravi\.\n1 sale worth ₹500 has no staff name\./);
  assert.equal(team.suggest, false);
  assert.match(ask("what are Priya's sales?").answer, /^Priya Raman \(Cashier\), this month: ₹3,000 .* Number 1 of 2 by sales\.$/);
  assert.match(ask("how is ravi?").answer, /no sales recorded/);
  assert.match(ask("how many employees do I have?").answer, /You have 2 employees\./);
  assert.equal(understand("how many laptops do we have?", products, people).intent, "product");
});

test("names are hidden, but words with a meaning of their own stay", () => {
  const { hideNames } = require("../src/services/questionService");
  const items = [{ name: "Basmati Rice 5 kg" }, { name: "Monthly membership" }, { name: "Leak proof bottle" }];
  const people = [{ name: "Priya Raman" }];
  const hide = (question) => hideNames(question, items, people);
  assert.equal(hide("How much basmati rice is left?"), "how much ITEM is left");
  assert.equal(hide("whose membership ends this week"), "whose membership ends this week");
  assert.equal(hide("What did Priya sell?"), "what did PERSON sell");
  assert.equal(hide("show my sales"), "show my sales");
});

test("a topic from the model still uses names, periods and amounts in the question", () => {
  const topic = (question, found) => understand(question, products, [], found);
  assert.equal(topic("did any milk go today?", "sales").intent, "productSales");
  assert.equal(topic("did any milk go today?", "sales").period, "today");
  assert.equal(topic("what do I keep on milk?", "profit").intent, "productProfit");
  assert.equal(topic("do we have biscuits?", "product").intent, "unknownProduct");
  assert.equal(topic("What if sales fall 20%?", "sales").intent, "simulate");
  assert.equal(topic("tell me a joke about sales", "unrelated").intent, "unrelated");
  assert.equal(topic("how was business?", null).intent, "overview");
  assert.equal(topic("Give me ways to bring in more people", "advice").intent, "advice");
  assert.equal(topic("How can I improve my health?", null).intent, "unrelated");
});

test("the closest examples decide the topic, and a far question gets none", () => {
  const { vote } = require("../src/services/topicService");
  const near = [["sales", 0.8], ["profit", 0.9], ["sales", 0.89], ["sales", 0.88], ["price", 0.2]];
  const scored = near.map(([topic, score]) => ({ topic, score }));
  assert.equal(vote(scored).topic, "sales"); // two close examples beat one that is slightly closer
  assert.deepEqual(vote(scored).others, ["profit", "price"]); // close, so the others are offered
  assert.deepEqual(vote([{ topic: "sales", score: 0.9 }]), { topic: "sales", others: [] });
  assert.equal(vote([{ topic: "sales", score: 0.3 }]).topic, null);
  assert.equal(vote([]).topic, null);
});

test("only topics this business uses are suggested", () => {
  const { suggestQuestions } = require("../src/services/topicService");
  assert.equal(suggestQuestions(["memberships", "sales"], ["memberships"]).length, 1);
  assert.deepEqual(suggestQuestions(["unrelated", "product"]), []);
});

test("every example topic has an answer", () => {
  const examples = require("../src/config/questionExamples");
  for (const [topic, questions] of Object.entries(examples)) {
    assert.ok(questions.length >= 4, topic);
    if (!["product", "person"].includes(topic)) assert.doesNotMatch(questions[0], /ITEM|PERSON/, topic);
    assert.equal(new Set(questions).size, questions.length, topic);
  }
  const scored = require("./ai-questions");
  const known = new Set(Object.values(examples).flat().map((question) => question.toLowerCase()));
  // A question used for the score must never be an example, or the score means nothing.
  for (const { question } of scored) assert.equal(known.has(question.toLowerCase()), false, question);
});
