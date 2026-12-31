// Understands an English question and answers it from real figures.
// No AI is involved here, so every figure matches the database.

const LOW_STOCK_DEFAULT = 10;

const COMPARE = /\b(compar\w*|versus|vs|than)\b/;
const MONTH_WORD = /\bmonths?\b/;

// Used when the meaning-based search in topicService is not available.
// Checked in order: the first match wins.
const INTENT_PATTERNS = [
  ["briefing", /\b(briefing|brief me|(daily|morning|today s|todays) (business )?(summary|report|update))\b/],
  ["leaks", /\b(leaks?|leakage|leaking|duplicate\w*|double (payment|paid|bill)|twice|wast(e|ed|ing|age)|unnecessary (expenses?|spending))\b/],
  ["risks", /\b(risks?|risky|danger\w*|threat\w*|problems?|go wrong)\b/],
  ["memberships", /\brenewals?\b|\b(members?|memberships?)\b.*\b(expir\w*|end|ends|ending|ended|renew\w*|due|over|active)\b|\b(expir\w*|ending|renew\w*|active)\b.*\b(members?|memberships?)\b/],
  ["appointments", /\b(appointments?|bookings?)\b/],
  ["forecast", /\b(forecast\w*|predict\w*|days left|(order|purchase|buying) list|what (should|do|must) (i|we) (order|buy)|how (much|many)( \w+){0,4} (order|buy)|when( \w+){0,5} (run out|finish|end))\b/],
  ["attention", /\b(today s plan|todays plan|plan for today|what should i do|what to do|attention|urgent\w*|immediate\w*|priorit\w*)\b/],
  // Asking how to change something. Expenses have their own answer.
  ["advice", /\b(get|attract|bring|gain|find)\b.*\bcustomers?\b|^(?!.*\b(expenses?|spending)\b).*\bhow (can|do|should|to)\b.*\b(earn|make) (more|money)\b/],
  ["suppliers", /\b(suppliers?|purchase orders?|(waiting|pending|open) (purchase )?orders?|orders?( \w+){0,2} (waiting|pending|on the way|late|arriv\w*))\b/],
  ["customers", /\b(customers?|patients?|members)\b/],
  // Salaries are answered from expenses, so those questions are left for the expenses pattern.
  ["staff", /^(?!.*\b(salary|salaries|expenses?)\b).*\b(employees?|staffs?|workers?|sales ?(person|persons|man|men|people)|who(?= .*\b(s[eo]l|sale|work|perform)))/],
  ["slowSellers", /\b(not selling|isn t selling|unsold|dead stock|slow\w*( moving| selling)?)\b/],
  ["topSellers", /\b(best ?sell\w*|top ?sell\w*|top revenue|most sold|most selling|(sells?|selling|sold) (the )?(most|best|better|well)|popular|fast moving)\b/],
  ["advice", /\b(grow|growth|improve|increase|boost|better|develop\w*|strateg\w*|ideas?|advice|advise|suggest\w*|tips?)\b/],
  ["profit", /\b(profits?|profitable|loss|margins?)\b/],
  ["expenses", /\b(expenses?|spen[dt]|spending|rent|salary|salaries|electricity|current bill|eb bill|transport|petrol|diesel|maintenance|repairs?|marketing|adverti\w*|tax|taxes|gst|bills?)\b/],
  ["sales", /\b(revenue|sales?|sold|sells?|selling|income|turnover|earn\w*)\b/],
  ["price", /\b(cheap\w*|expensive|costl\w*|costly|priciest|highest price|lowest price|prices?)\b/],
  ["restock", /\b(re-?stock\w*|re-?order\w*|low|running out|run out|out of stock|shortage|finish\w*)\b/],
  ["category", /\bcategor\w*\b/],
  ["value", /\b(value|valuable|worth|top)\b/],
  ["count", /\b(how many|count|number of|total|list|show)\b/],
  ["overview", /\b(business|shop|store|gym|clinic|perform\w*|summary|overview|status|how is|how are)\b/],
];

// Words that point to one expense category.
const EXPENSE_CATEGORY_PATTERNS = [
  ["Rent", /\brent\b/],
  ["Salaries", /\b(salary|salaries|wages?)\b/],
  ["Electricity", /\b(electricity|power bill|current bill|eb bill)\b/],
  ["Stock purchase", /\bstock purchases?\b/],
  ["Transport", /\b(transport|petrol|diesel)\b/],
  ["Maintenance", /\b(maintenance|repairs?)\b/],
  ["Marketing", /\b(marketing|adverti\w*)\b/],
  ["Taxes and fees", /\b(tax|taxes|gst)\b/],
];

// Checked in order, so "last month" is found before "month".
const PERIOD_PATTERNS = [
  ["unsupported", /\b(tomorrow|next (week|month|year))\b/],
  ["today", /\b(today|todays)\b/],
  ["yesterday", /\b(yesterday|yesterdays)\b/],
  ["lastMonth", /\b(last|previous) (month|months)\b/],
  ["last30", /\b(last|past) 30 days\b/],
  ["unsupported", /\b(last|previous) year\b/],
  ["week", /\b(week|weekly|7 days)\b/],
  ["month", /\b(month|monthly|months)\b/],
  ["unsupported", /\b(january|february|april|june|july|august|september|october|november|december|(19|20)\d\d|in (march|may)|next|quarter\w*)\b/],
  ["year", /\b(year|yearly)\b/],
  ["all", /\b(all time|overall|so far|ever|till now)\b/],
];

const normalise = (text) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

// "laptop" also matches "laptops".
function mentions(questionWords, name) {
  const words = normalise(name).split(" ").filter((word) => word.length >= 3);
  // "tea" finds "teas" but not "team".
  const found = (word) => (q) => (word.length === 3 ? q.startsWith(word) && /^s?$/.test(q.slice(3)) : q.startsWith(word));
  return words.length > 0 && words.every((word) => questionWords.some(found(word)));
}

// Words such as "monthly" or "membership" already mean something in a question.
const hasMeaning = (word) => [...INTENT_PATTERNS, ...PERIOD_PATTERNS].some(([, pattern]) => pattern.test(word));

// "rice" finds "Basmati Rice 5 kg". Words that already mean something here, such as
// "monthly" in "Monthly membership", don't count as naming a product.
function partlyMentions(questionWords, name) {
  return normalise(name)
    .split(" ")
    .filter((word) => word.length >= 3 && !/^\d|^(the|and|for|all|new|big|set|box|pack|kit)$/.test(word) && !hasMeaning(word))
    // Short names such as "tea" must match in full, so "team" isn't tea.
    .some((word) => questionWords.some((q) => (word.length === 3 ? q === word : q.startsWith(word))));
}

const RAISE = /\b(rais\w*|increas\w*|hik\w*|rise|rises|up)\b/;
const LOWER = /\b(reduc\w*|decreas\w*|lower\w*|cut|drop\w*|discount\w*|off|fall|falls|down)\b/;

const PRICE_WORD = /\b(prices?|rate|rates|discount\w*)\b/;
const SALES_WORD = /\b(sales?|business)\b/;
const EXPENSE_WORD = /\b(expenses?|costs|spending)\b/;

// Reads "what if sales fall 20%". Each number belongs to the closest
// kind of change before it, so "price up 5% and sales down 10%" gives both.
function readBusinessChange(question) {
  const text = question.toLowerCase();
  // "How can I increase sales by 20%?" asks for advice, not arithmetic.
  if (/\bhow (can|do|to|should|could)\b/.test(text)) return null;
  const changes = {};
  for (const part of text.split(/,|\band\b|\bbut\b|(?<=(?:%|percent)\s*\p{L}+)\s+(?=(?:sales?|prices?|expenses?)\b)/u)) {
    const found = part.match(/(\d+(?:\.\d+)?)\s*(%|percent)/);
    if (!found) continue;
    const name = PRICE_WORD.test(part) ? "price" : EXPENSE_WORD.test(part) ? "expense" : SALES_WORD.test(part) ? "volume" : null;
    const direction = RAISE.test(part) ? 1 : LOWER.test(part) ? -1 : 0;
    if (!name || direction === 0) return null;
    changes[name] = Math.max(-100, Math.min(200, direction * Number(found[1])));
  }
  return Object.keys(changes).length > 0 ? changes : null;
}

// Reads "raise milk by 5", "milk 10% off" or "sell milk for ₹45". Returns a function
// from today's price to the price being tried, or null when no price change is described.
function readPriceChange(question, products) {
  let text = question.toLowerCase().replace(/,(?=\d)/g, "");
  // Numbers inside names and sizes are not prices.
  for (const { name } of products) text = text.replace(name.toLowerCase(), " ");
  text = text.replace(/\b\d+(\.\d+)?\s*(kg|g|gm|gram|l|ltr|litre|ml|pcs|days?|months?|units?)\b/g, " ");
  if (!/₹|\b(price|prices|rate|rs|rupees?|percent|profit|what if)\b|%/.test(text)) return null;

  // "milk sales fall 20%" is about how much is sold, not the price.
  if (SALES_WORD.test(text) && !PRICE_WORD.test(text) && /%|percent/.test(text)) return null;

  const found = text.match(/(\d+(?:\.\d+)?)\s*(%|percent)?/);
  if (!found) return null;
  const amount = Number(found[1]);
  const money = (value) => Math.max(0, Math.round(value * 100) / 100);
  if (!found[2] && /\b(to|for|at)\s*(₹|rs\.?)?\s*\d/.test(text)) return () => money(amount);
  const direction = RAISE.test(text) ? 1 : LOWER.test(text) ? -1 : 0;
  if (direction === 0) return null;
  return (price) => money(found[2] ? price * (1 + (direction * amount) / 100) : price + direction * amount);
}

// What the owner wants to improve. Undefined means the business as a whole.
const TOPICS = [
  ["customers", /\bcustomers?\b/],
  ["price", /\b(prices?|pricing)\b/],
  ["stock", /\b(stocks?|inventory)\b/],
  ["expenses", /\b(expenses?|costs?|spend\w*|save|savings?)\b/],
  ["sales", /\b(sales?|sell\w*|revenue|turnover|marketing|offers?)\b/],
  ["profit", /\b(profits?|margins?|earn\w*|money)\b/],
];
const BUSINESS_WORD = /\b(business\w*|shop|store|gym|clinic|staff|service|products?|items?|competit\w*|market|growth)\b/;
// Words that leave "how can I improve?" just as open as before
const FILLER = /^(give|some|good|best|more|please|tell|what|which|should|could|would|have|need|want|this|that|with|your|ideas?|advice|advise|suggest\w*|tips?|improve\w*|increase|better|boost|grow|develop\w*|strateg\w*|today|month)$/;

// "Priya" finds "Priya Raman".
function mentionsPerson(questionWords, name) {
  return normalise(name)
    .split(" ")
    .filter((word) => word.length >= 3)
    .some((word) => questionWords.some((q) => q === word || q === `${word}s`));
}

// `topic` comes from topicService. Without one, the word patterns above decide.
function understand(question, products, employees = [], topic = null) {
  const text = normalise(question).replace(/\bselling prices?\b/g, "price");
  const words = text.split(" ");
  const categories = [...new Set(products.map((product) => product.category))];
  const category = categories.find((name) => mentions(words, name));
  let matched = products.filter((product) => mentions(words, product.name));
  if (matched.length === 0 && !category) matched = products.filter((product) => partlyMentions(words, product.name));
  // "leak proof bottle" is a product, so naming one rules these out.
  const wholeBusiness = ["briefing", "leaks", "risks"];
  const byWords = INTENT_PATTERNS.find(
    ([name, pattern]) => pattern.test(text) && !(matched.length > 0 && wholeBusiness.includes(name)),
  )?.[0];
  const intent = topic || byWords;

  const period = PERIOD_PATTERNS.find(([, pattern]) => pattern.test(text))?.[0];

  const newPrice = matched.length > 0 ? readPriceChange(question, matched) : null;
  if (newPrice) return { intent: "whatIf", products: matched.slice(0, 3), newPrice };
  const changes = matched.length === 0 && !category ? readBusinessChange(question) : null;
  if (changes) return { intent: "simulate", changes };
  if (wholeBusiness.includes(intent)) return { intent };
  if (["memberships", "appointments"].includes(intent)) return { intent };
  if (intent === "forecast") return { intent, products: matched };
  const people = employees.filter((employee) => mentionsPerson(words, employee.name));
  if (people.length > 0 && matched.length === 0) return { intent: "person", people, period };
  if (matched.length === 0 && COMPARE.test(text) && MONTH_WORD.test(text)) return { intent: "compareMonths", period: "month" };
  if (intent === "compareMonths") return { intent, period: "month" };
  if (intent === "unrelated") return { intent };
  if (intent === "product" && matched.length === 0) return { intent: category ? "categoryDetail" : "unknownProduct", category };
  if (intent === "person") return { intent: "staff", period };
  if (intent === "attention") return { intent, period: "month" };
  if (["customers", "suppliers"].includes(intent)) return { intent, period };
  if (intent === "staff") {
    return { intent, period, listOnly: /\b(how many|list|show|names?|who are)\b/.test(text) };
  }
  if (intent === "profit") {
    if (matched.length > 0) return { intent: "productProfit", products: matched, period };
    const ranking = /\b(most|highest|top|best|which)\b/.test(text);
    return { intent: ranking ? "topProfit" : "profit", period };
  }
  if (intent === "expenses") {
    return {
      intent,
      period,
      expenseCategory: EXPENSE_CATEGORY_PATTERNS.find(([, pattern]) => pattern.test(text))?.[0],
      // A plain "how much" needs no advice; asking how to spend less does.
      advice: /\b(reduc\w*|cut\w*|save|saving|lower|less)\b/.test(text),
    };
  }
  if (["sales", "topSellers", "slowSellers"].includes(intent)) {
    // Naming a product or category narrows the answer to it.
    if (matched.length > 0) return { intent: "productSales", products: matched, period };
    if (category) return { intent: "categorySales", category, period };
    return { intent, period: period || (intent === "slowSellers" ? "last30" : undefined) };
  }
  if (matched.length > 0) return { intent: "product", products: matched, advice: intent === "advice" };
  if (category && intent !== "advice") return { intent: "categoryDetail", category };
  if (intent === "advice") {
    const area = TOPICS.find(([, pattern]) => pattern.test(text))?.[0];
    // "How can I improve my health?" sounds the same, but it isn't about the business.
    // topicService already tells these apart, so this is only for when it is not available.
    const elsewhere = !topic && !area && !category && !BUSINESS_WORD.test(text) && words.some((word) => word.length >= 4 && !FILLER.test(word));
    return elsewhere ? { intent: "unrelated" } : { intent, period, topic: area, category, advice: true };
  }
  return { intent: intent || null, period };
}

const number = (value) => value.toLocaleString("en-IN");
const rupees = (value) =>
  `₹${value.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
const count = (value, word) => `${number(value)} ${word}${value === 1 ? "" : "s"}`;
const thresholdOf = (product) => product.lowStockThreshold ?? LOW_STOCK_DEFAULT;

const isService = (product) => product.type === "service";
const itemWord = (metrics) => (metrics.totals.services > 0 ? "item" : "product");

function describeStock(product) {
  if (isService(product)) return "service";
  const threshold = thresholdOf(product);
  if (product.quantity <= 0) return `out of stock, threshold ${number(threshold)}`;
  const state = product.quantity <= threshold ? "low stock" : "in stock";
  return `${count(product.quantity, "unit")} left, threshold ${number(threshold)}, ${state}`;
}

const signedMoney = (value) => (value < 0 ? `-${rupees(-value)}` : rupees(value));

function profitLines(profit) {
  if (!profit.complete) {
    const names = profit.missingCost;
    return [
      `${profit.label}: I can't give a profit figure yet. No cost price is set for ${names.slice(0, 5).join(", ")}${names.length > 5 ? ` and ${names.length - 5} more` : ""}.`,
      "Add the cost where you list what you sell.",
    ];
  }
  return [
    `${profit.label}: net ${profit.netProfit < 0 ? "loss" : "profit"} ${rupees(Math.abs(profit.netProfit))}.`,
    `- Revenue: ${rupees(profit.revenue)}`,
    `- Cost of items sold: ${rupees(profit.costOfGoods)}`,
    `- Gross profit: ${signedMoney(profit.grossProfit)}`,
    `- Expenses: ${rupees(profit.operatingExpenses)}`,
    ...(profit.stockPurchases > 0
      ? [`Stock purchases of ${rupees(profit.stockPurchases)} are left out, because that cost counts when the items sell.`]
      : []),
  ];
}

function changeText(now, before) {
  const difference = Math.round((now - before) * 100) / 100;
  if (difference === 0) return "no change";
  const direction = difference > 0 ? "up" : "down";
  // A percentage only means something when the earlier figure is above zero.
  const percent = before > 0 ? ` (${Math.round((Math.abs(difference) / before) * 100)}%)` : "";
  return `${direction} ${rupees(Math.abs(difference))}${percent}`;
}

function compareLines(sales, expenses, profit, previous) {
  if (previous.sales.sales === 0 && previous.expenses.count === 0) {
    return [`Nothing is recorded for ${previous.sales.label}, so there is nothing to compare with.`, salesLine("This month", sales)];
  }
  const line = (name, now, before) => `- ${name}: ${signedMoney(now)}, was ${signedMoney(before)}, ${changeText(now, before)}`;
  return [
    `This month so far, compared with ${previous.sales.label}:`,
    line("Revenue", sales.revenue, previous.sales.revenue),
    line("Expenses", expenses.total, previous.expenses.total),
    profit.complete && previous.profit.complete
      ? line("Net profit", profit.netProfit, previous.profit.netProfit)
      : "- Net profit: can't be compared until every item sold has a cost price",
    `- Sales made: ${number(sales.sales)}, was ${number(previous.sales.sales)}`,
  ];
}

function planLines(plan) {
  if (plan.length === 0) return ["Nothing needs urgent attention today. Stock, prices and spending look fine."];
  return [
    "Today's plan, most important first:",
    ...plan.map((action, index) => {
      const amount = action.amount > 0 ? ` ${rupees(action.amount)} ${action.amountLabel}.` : "";
      return `${index + 1}. ${action.title}. ${action.detail}.${amount}`;
    }),
  ];
}

function describeForecast(item) {
  if (item.status === "unknown") return `${number(item.quantity)} left, not enough sales yet to forecast`;
  if (item.order === null) return "out of stock, not enough sales yet to suggest an order";
  const left =
    item.status === "out" ? "out of stock" : item.daysLeft === 0 ? "runs out today" : `lasts about ${count(item.daysLeft, "day")}`;
  const cost = item.orderCost ? `, about ${rupees(item.orderCost)}` : "";
  const coming = item.onOrder > 0 ? `, ${number(item.onOrder)} already on order` : "";
  return item.order > 0 ? `${left}${coming}, order ${number(item.order)}${cost}` : `${left}${coming || ", no order needed"}`;
}

function forecastLines({ cover, items, orderCost, ordersWithoutCost }, products) {
  if (items.length === 0) return ["You have no stocked products, so there is nothing to forecast."];
  if (products.length > 0) {
    const ids = products.map((p) => String(p._id));
    const chosen = items.filter((item) => ids.includes(item.productId));
    if (chosen.length === 0) return [`${products[0].name} is a service, so it has no stock to run out.`];
    return chosen.slice(0, 5).map((item) =>
      item.perDay === null
        ? `${item.name}: ${describeForecast(item)}.`
        : `${item.name}: ${number(item.quantity)} left, sells about ${number(item.perDay)} a day. It ${item.status === "out" ? "is " : ""}${describeForecast(item)}.`,
    );
  }
  const toOrder = items.filter((item) => item.order > 0);
  if (toOrder.length === 0) {
    return items.every((item) => item.perDay === null)
      ? ["There are not enough sales yet to forecast. Each product needs 7 days and 3 sales."]
      : [`Nothing needs ordering for the next ${cover} days.`];
  }
  return [
    `Order list for the next ${cover} days, most urgent first:`,
    ...toOrder.slice(0, 10).map((item) => `- ${item.name}: ${describeForecast(item)}`),
    ...(toOrder.length > 10 ? [`And ${toOrder.length - 10} more on the Planner page.`] : []),
    ...(orderCost > 0 ? [`Total cost: about ${rupees(orderCost)}${ordersWithoutCost.length > 0 ? ", without items that have no cost price" : ""}.`] : []),
  ];
}

function briefingLines({ today, yesterday, highRisks, leaks }) {
  const { revenue, sales, spent, top, change } = yesterday;
  const compared =
    change === null ? "" : change === 0 ? ", the same as your daily average" : `, ${Math.abs(change)}% ${change > 0 ? "above" : "below"} your daily average`;
  return [
    sales > 0
      ? `Yesterday you sold ${rupees(revenue)} from ${count(sales, "sale")}${compared}. ${top} sold the most.`
      : "No sales were recorded yesterday.",
    ...(spent > 0 ? [`You spent ${rupees(spent)} yesterday.`] : []),
    today.sales > 0 ? `Today so far: ${rupees(today.revenue)} from ${count(today.sales, "sale")}.` : "No sales are recorded today yet.",
    ...(highRisks.length > 0 ? [`High risk: ${highRisks.join(", ").toLowerCase()}.`] : []),
    ...(leaks > 0 ? [`${count(leaks, "expense")} to check for a money leak.`] : []),
  ];
}

function describeLeak(leak) {
  if (leak.type === "duplicate") return `${leak.title}: ${rupees(leak.amount)} may have been paid twice`;
  if (leak.type === "high") return `${leak.title}: ${rupees(leak.paid)}, usually about ${rupees(leak.usual)}`;
  return `${leak.title}: ${leak.times} payments add up to ${rupees(leak.amount)}`;
}

function leakLines(leaks) {
  if (leaks.length === 0) return ["No money leaks found in the last 30 days. I check for double payments, unusually high bills and small payments that add up."];
  return ["Expenses to check, from the last 30 days:", ...leaks.map((leak) => `- ${describeLeak(leak)}`)];
}

function riskLines(risks) {
  const found = risks.filter((risk) => ["high", "medium"].includes(risk.level));
  const unknown = risks.filter((risk) => risk.level === "unknown").map((risk) => risk.title.toLowerCase());
  return [
    ...(found.length > 0
      ? ["Risks, most serious first:", ...found.map((risk) => `- ${risk.level === "high" ? "High" : "Watch"}: ${risk.title.toLowerCase()}. ${risk.detail}.`)]
      : [unknown.length === risks.length ? "There isn't enough data yet to check your risks." : "No risks found in what I can check."]),
    ...(unknown.length > 0 && unknown.length < risks.length ? [`Not enough data yet for: ${unknown.join(", ")}.`] : []),
  ];
}

function simulateLines(result) {
  if (result.status === "noSales") return ["There are no sales in the last month to work from yet."];
  if (result.status === "noCost") return [`Add a cost price first, so I can work out the profit: ${result.missingCost.slice(0, 5).join(", ")}.`];
  const names = { price: "prices", volume: "sales", expense: "expenses" };
  const changed = Object.entries(names)
    .filter(([key]) => result[key] !== 0)
    .map(([key, name]) => `${name} ${result[key] > 0 ? "up" : "down"} ${Math.abs(result[key])}%`);
  return [
    `With ${changed.join(" and ")}, using ${result.label.toLowerCase()}:`,
    `- Net profit now: ${signedMoney(result.now.net)}`,
    `- Net profit then: ${signedMoney(result.then.net)}`,
    result.difference === 0 ? "- No change" : `- You earn ${rupees(Math.abs(result.difference))} ${result.difference > 0 ? "more" : "less"}`,
    result.breakEven === null
      ? "- The goods would earn nothing, so no amount of sales covers your costs."
      : `- Sales of ${rupees(result.breakEven)} would cover all costs.`,
  ];
}

function whatIfLines(results) {
  return results.flatMap((r) => {
    const change = `${r.name} from ${rupees(r.price)} to ${rupees(r.newPrice)}`;
    if (r.newPrice === r.price) return [`${r.name} already costs ${rupees(r.price)}.`];
    if (r.status === "noCost") return [`${change}: add its cost price first, so I can work out the profit.`];
    if (r.status === "noSales") {
      return [`${change}: each sale would earn ${signedMoney(r.newMargin)}, now ${signedMoney(r.margin)}. It has no sales in the last ${r.days} days to compare with.`];
    }
    const lines = [
      `${change}, using the last ${count(r.days, "day")}:`,
      `- Now: ${count(r.units, "unit")} sold, ${signedMoney(r.profit)} gross profit`,
      `- Same sales at the new price: ${signedMoney(r.newProfit)} gross profit`,
    ];
    if (r.breakEvenUnits === null) lines.push("- Every sale would earn nothing or lose money, because the price isn't above the cost.");
    else if (r.profit <= 0) lines.push(`- Today's price earns nothing or loses money. The new price earns ${rupees(r.newMargin)} on each sale.`);
    else if (r.breakEvenUnits > r.units) lines.push(`- To earn the same as now, you need ${number(r.breakEvenUnits - r.units)} more sales.`);
    else lines.push(`- You can lose up to ${number(r.units - r.breakEvenUnits)} of ${number(r.units)} sales and still earn as much as now.`);
    return lines;
  });
}

function restockLines(metrics) {
  if (metrics.totals.products === 0) return ["You have no stocked products, so nothing needs restocking."];
  const { low, out } = metrics.totals;
  if (low + out === 0) return ["Nothing needs restocking. Every product is above its low-stock threshold."];
  return [
    `${count(low + out, "product")} ${low + out === 1 ? "needs" : "need"} restocking:`,
    ...metrics.attention.map((p) =>
      p.quantity <= 0
        ? `- ${p.name}: out of stock, threshold ${number(p.threshold)}`
        : `- ${p.name}: ${count(p.quantity, "unit")} left, threshold ${number(p.threshold)}`,
    ),
    ...(low + out > metrics.attention.length ? [`Showing the ${metrics.attention.length} lowest.`] : []),
  ];
}

const salesLine = (label, sales) =>
  sales.sales === 0
    ? `${label}: no sales recorded.`
    : `${label}: ${rupees(sales.revenue)} revenue from ${count(sales.sales, "sale")}, ${count(sales.units, "unit")} sold.`;

const expenseLine = (label, expenses) =>
  expenses.count === 0
    ? `${label}: no expenses recorded.`
    : `${label}: ${rupees(expenses.total)} spent across ${count(expenses.count, "expense")}.`;

const sellerLine = (p) => `- ${p.name}: ${rupees(p.revenue)}, ${count(p.units, "unit")} sold`;

function overviewLines({ totals, categories, sales, expenses, profit }) {
  const lines = [
    salesLine("Today", sales.today),
    salesLine("This month", sales.month),
    expenseLine("Expenses this month", expenses.month),
    ...(profit.complete
      ? [`Net ${profit.netProfit < 0 ? "loss" : "profit"} this month: ${rupees(Math.abs(profit.netProfit))}.`]
      : []),
    ...(sales.topProducts.length > 0
      ? [`Top seller this month: ${sales.topProducts[0].name}, ${rupees(sales.topProducts[0].revenue)}.`]
      : []),
    ...(totals.services > 0 ? [`You offer ${count(totals.services, "service")}.`] : []),
    ...(totals.products > 0
      ? [
          `You have ${count(totals.products, "product")} and ${count(totals.units, "unit")}, worth ${rupees(totals.stockValue)} at selling price.`,
          `${number(totals.healthy)} in stock, ${number(totals.low)} low, ${number(totals.out)} out of stock.`,
        ]
      : []),
  ];
  if (totals.stockValue > 0) {
    const [top] = categories;
    const share = Math.round((top.stockValue / totals.stockValue) * 100);
    lines.push(`${top.category} holds the most stock value: ${rupees(top.stockValue)}, ${share}% of the total.`);
  }
  return lines;
}

// Counts only. Who comes to a clinic is shown on the Appointments page, not in answers.
function appointmentLines(summary) {
  if (!summary) return ["Appointments are switched off for your business. You can switch them on in Settings."];
  const { today, booked, arrived, done, missed, unbilled, tomorrow, week, byStaff } = summary;
  const parts = [[booked, "still to come"], [arrived, "waiting now"], [done, "seen"], [missed, "missed"]].filter(([n]) => n > 0).map(([n, text]) => `${number(n)} ${text}`);
  const named = byStaff.filter((row) => row.name);
  return [
    today === 0 ? "No appointments today." : `${count(today, "appointment")} today: ${parts.join(", ")}.`,
    ...(named.length > 0 ? ["Today by staff member:", ...named.slice(0, 5).map((row) => `- ${row.name}: ${number(row.count)}`)] : []),
    ...(unbilled > 0 ? [`${count(unbilled, "visit")} seen today ${unbilled === 1 ? "has" : "have"} no bill.`] : []),
    `${tomorrow === 0 ? "None" : number(tomorrow)} tomorrow, and ${number(week)} in the 7 days from today.`,
  ];
}

// "Open orders" means purchase orders in a shop, so the caller first checks that the business takes table orders.
const asksAboutTables = (question) =>
  /\b(open|running|pending|waiting|unbilled|current|unpaid) (table |takeaway )?(orders?|tables?|bills?)\b|\btables?\b.*\b(open|free|busy|empty|occupied|full|waiting)\b|\b(free|busy|empty|occupied) tables?\b|\bhow many (tables?|takeaways?)\b/.test(normalise(question)) &&
  !/\b(purchase|suppliers?)\b/.test(normalise(question));

function tableLines({ tables, busy, takeaway, total, open }) {
  if (busy + takeaway === 0) return [`No orders are open${tables > 0 ? `, and all ${count(tables, "table")} are free` : ""}.`];
  return [
    `${busy === 0 ? "No tables are" : busy === 1 ? "1 table is" : `${number(busy)} tables are`} busy${tables > 0 ? ` out of ${number(tables)}` : ""}, with ${count(takeaway, "takeaway order")} open.`,
    `Not billed yet: ${rupees(total)}.`,
    "Open the longest:",
    ...open.map((order) => `- ${order.place}: ${count(order.units, "item")}, ${rupees(order.total)}`),
  ];
}

function memberLines(summary) {
  if (!summary) return ["Memberships are switched off for your business. You can switch them on in Settings."];
  const { total, active, ending, expired } = summary;
  if (total === 0) return ["No one has a plan yet. Add plans and members on the Memberships page."];
  const line = (p) => `- ${p.name}, ${p.planName}: ${p.daysLeft < 0 ? `ended ${count(-p.daysLeft, "day")} ago` : p.daysLeft === 0 ? "ends today" : `ends in ${count(p.daysLeft, "day")}`}`;
  const list = (title, rows) => (rows.length > 0 ? [title, ...rows.slice(0, 5).map(line), ...(rows.length > 5 ? [`And ${number(rows.length - 5)} more on the Memberships page.`] : [])] : []);
  return [
    `${count(active, "member")} ${active === 1 ? "has" : "have"} a running plan.`,
    ...(ending.length > 0 ? list("Ending in the next 7 days:", ending) : ["None ends in the next 7 days."]),
    ...list("Ended and not renewed:", expired),
  ];
}

function supplierLines(summary) {
  if (!summary) return ["Suppliers are switched off for your business. You can switch them on in Settings."];
  const { label, count: total, waiting, bought } = summary;
  if (total === 0 && waiting.length === 0 && bought.length === 0) return ["No suppliers are added yet. Add them on the Suppliers & orders page."];
  return [
    `You have ${count(total, "supplier")}. ${waiting.length === 0 ? "No orders are" : waiting.length === 1 ? "1 order is" : `${number(waiting.length)} orders are`} waiting to arrive.`,
    ...waiting.slice(0, 5).map((o) => `- PO-${o.number}, ${o.supplierName}: ${o.items.slice(0, 4).map((i) => `${i.name} × ${number(i.ordered)}`).join(", ")}${o.items.length > 4 ? ` and ${o.items.length - 4} more` : ""}${o.late ? ", late" : ""}`),
    ...(bought.length > 0 ? [`${label}, bought from:`, ...bought.slice(0, 5).map((s) => `- ${s.name}: ${rupees(s.total)} from ${count(s.orders, "order")}`)] : []),
  ];
}

// `word` is what this business calls them: customer, patient or member.
function customerLines(summary, word) {
  if (!summary) return ["That module is switched off for your business. You can switch it on in Settings."];
  const { label, count: total, buyers, unnamed, top } = summary;
  if (total === 0) return [`No ${word}s are added yet. Add them on the ${word[0].toUpperCase()}${word.slice(1)}s page, then choose them when you record a sale.`];
  return [
    `You have ${count(total, word)}. ${label}, ${number(buyers)} of them bought something.`,
    ...(top.length > 0 ? ["Spent the most:", ...top.map((p) => `- ${p.name}: ${rupees(p.spent)} from ${count(p.purchases, "sale")}`)] : []),
    ...(unnamed > 0 ? [`${count(unnamed, "sale")} had no name, so the real numbers may be higher.`] : []),
  ];
}

// Returns the exact answer, and whether a business suggestion would add anything.
// `sales`, `expenses` and `profit` hold the figures for the period the question asks about.
function staffLines({ label, staff, unassigned }, listOnly) {
  const active = staff.filter((person) => person.active);
  if (staff.length === 0) return ["No employees are added yet. Add them on the Employees page."];
  if (listOnly) {
    return [
      `You have ${count(active.length, "employee")}.`,
      ...active.slice(0, 15).map((p) => `- ${p.name}: ${p.role}${p.department ? `, ${p.department}` : ""}`),
      ...(active.length > 15 ? ["Showing the first 15."] : []),
    ];
  }

  const sold = staff.filter((person) => person.sales > 0);
  const without = active.filter((person) => person.sales === 0).map((person) => person.name);
  const noName =
    unassigned.sales > 0
      ? [`${count(unassigned.sales, "sale")} worth ${rupees(unassigned.revenue)} ${unassigned.sales === 1 ? "has" : "have"} no staff name.`]
      : [];
  if (sold.length === 0) return [`${label}: no sales are recorded against any employee.`, ...noName];
  return [
    `${label}, highest sales first:`,
    ...sold.slice(0, 10).map((p) => `- ${p.name}${p.active ? "" : " (left)"}: ${rupees(p.revenue)} from ${count(p.sales, "sale")}, average ${rupees(p.averageSale)}`),
    ...(without.length > 0 ? [`No sales recorded: ${without.slice(0, 10).join(", ")}.`] : []),
    ...noName,
    "This counts recorded sales only, not other work.",
  ];
}

function personLines({ label, staff }, people) {
  return people.slice(0, 5).map(({ _id }) => {
    const person = staff.find((p) => String(p._id) === String(_id));
    const about = `${person.name} (${person.role}${person.active ? "" : ", left"}), ${label.toLowerCase()}`;
    if (person.sales === 0) return `${about}: no sales recorded.`;
    const sellers = staff.filter((p) => p.sales > 0);
    const rank = sellers.filter((p) => p.revenue > person.revenue).length + 1;
    return `${about}: ${rupees(person.revenue)} from ${count(person.sales, "sale")}, ${count(person.units, "unit")}, average ${rupees(person.averageSale)}. Number ${rank} of ${sellers.length} by sales.`;
  });
}

// `advice` holds the plan and forecast, or the price checks.
// `previous` holds the same figures for last month, for comparisons.
function analyse(understood, metrics, products, sales, expenses, profit, previous, staff, advice) {
  const { intent } = understood;
  const reply = (lines, suggest = false) => ({ answer: lines.join("\n"), suggest });

  if (intent === "unrelated" || !intent) {
    return reply(["I can only answer about this business: sales, expenses, staff, products, prices and stock. Please ask in English."]);
  }
  if (intent === "unknownProduct") {
    return reply(["I can't find that product in your list. Check its name on the products page."]);
  }
  if (understood.period === "unsupported" && /sales|sellers|expenses|profit|staff|person|customers|suppliers/i.test(intent)) {
    return reply(["I can report on today, yesterday, the last 7 or 30 days, this month, last month, this year or all time. Try one of those."]);
  }

  if (intent === "tables") return reply(tableLines(advice.tables));
  if (intent === "appointments") return reply(appointmentLines(advice.appointments));
  if (intent === "memberships") return reply(memberLines(advice.members));
  if (intent === "suppliers") return reply(supplierLines(advice.orders));
  if (intent === "customers") return reply(customerLines(advice.customers, advice.word));
  // No AI suggestion here: a model should not judge people from sales figures alone.
  if (intent === "staff") return reply(staffLines(staff, understood.listOnly));
  if (intent === "person") return reply(personLines(staff, understood.people));
  if (intent === "compareMonths") return reply(compareLines(sales, expenses, profit, previous));
  if (intent === "attention") return reply(planLines(advice.plan));
  if (intent === "forecast") return reply(forecastLines(advice.forecast, understood.products || []));
  if (intent === "briefing") return reply(["Daily business briefing:", ...advice.briefing.lines, ...(advice.plan.length > 0 ? [`First thing to do: ${advice.plan[0].title}.`] : [])]);
  if (intent === "risks") return reply(riskLines(advice.risks));
  if (intent === "leaks") return reply(leakLines(advice));
  if (intent === "simulate") return reply(simulateLines(advice));
  if (intent === "whatIf") return reply(whatIfLines(advice));

  if (intent === "expenses") {
    const { expenseCategory } = understood;
    const label = expenseCategory ? `${expenseCategory}, ${expenses.label.toLowerCase()}` : expenses.label;
    if (expenses.count === 0) return reply([expenseLine(label, expenses)]);
    return reply(
      [
        expenseLine(label, expenses),
        ...(expenseCategory
          ? expenses.largest.map((e) => `- ${e.title}: ${rupees(e.amount)}`)
          : ["By category:", ...expenses.byCategory.map((c) => `- ${c.category}: ${rupees(c.total)}`)]),
        ...(expenseCategory ? [] : [`Largest single expense: ${expenses.largest[0].title}, ${rupees(expenses.largest[0].amount)}.`]),
      ],
      understood.advice,
    );
  }
  if (intent === "profit") return reply(profitLines(profit), true);
  if (intent === "topProfit") {
    const known = sales.byProduct.filter((p) => p.profit !== null).sort((a, b) => b.profit - a.profit);
    const missing = sales.byProduct.filter((p) => p.profit === null).map((p) => p.name);
    if (sales.sales === 0) return reply([salesLine(sales.label, sales)]);
    return reply([
      ...(known.length > 0
        ? [`${sales.label}, highest gross profit first (before expenses):`, ...known.slice(0, 5).map((p) => `- ${p.name}: ${signedMoney(p.profit)} from ${count(p.units, "unit")}`)]
        : []),
      ...(missing.length > 0 ? [`No cost price set for: ${missing.slice(0, 5).join(", ")}.`] : []),
    ]);
  }
  if (intent === "productProfit") {
    return reply(
      understood.products.slice(0, 5).map((p) => {
        const sold = sales.byProduct.find((s) => s.productId === String(p._id));
        const each = p.costPrice == null ? "" : ` Each unit makes ${signedMoney(p.price - p.costPrice)}.`;
        if (!sold) return `${p.name}, ${sales.label.toLowerCase()}: no sales recorded.${each}`;
        if (sold.profit === null) return `${p.name}: no cost price is set, so I can't work out its profit.`;
        return `${p.name}, ${sales.label.toLowerCase()}: ${signedMoney(sold.profit)} gross profit from ${count(sold.units, "unit")}.${each}`;
      }),
    );
  }
  if (metrics.totals.products + metrics.totals.services === 0 && metrics.sales.month.sales === 0) {
    return reply(["Nothing is listed yet. Add your first product or service to see insights."]);
  }

  switch (intent) {
    case "sales":
      return reply(
        [
          salesLine(sales.label, sales),
          ...(sales.byProduct.length > 0 ? ["Highest revenue:", ...sales.byProduct.slice(0, 5).map(sellerLine)] : []),
        ],
        sales.sales > 0,
      );
    case "topSellers":
      return sales.sales === 0
        ? reply([salesLine(sales.label, sales)])
        : reply([`${sales.label}, highest revenue first:`, ...sales.byProduct.slice(0, 5).map(sellerLine)], true);
    case "slowSellers": {
      const sold = new Set(sales.byProduct.map((p) => p.productId));
      const unsold = products.filter((p) => (isService(p) || p.quantity > 0) && !sold.has(String(p._id)));
      if (unsold.length === 0) return reply([`${sales.label}: everything you offer has sold at least once.`]);
      return reply(
        [
          `${sales.label}: ${count(unsold.length, itemWord(metrics))} with no sales:`,
          ...unsold.slice(0, 10).map((p) =>
            isService(p)
              ? `- ${p.name}: service, ${rupees(p.price)}`
              : `- ${p.name}: ${count(p.quantity, "unit")} in stock, worth ${rupees(p.price * p.quantity)}`,
          ),
          ...(unsold.length > 10 ? ["Showing the first 10."] : []),
        ],
        true,
      );
    }
    case "productSales":
      return reply(
        understood.products.slice(0, 5).map((p) => {
          const sold = sales.byProduct.find((s) => s.productId === String(p._id));
          const result = sold
            ? `${count(sold.units, "unit")} sold for ${rupees(sold.revenue)}`
            : "no sales recorded";
          return `${p.name}, ${sales.label.toLowerCase()}: ${result}.${isService(p) ? "" : ` ${count(p.quantity, "unit")} left in stock.`}`;
        }),
      );
    case "categorySales": {
      const items = sales.byProduct.filter((p) => p.category === understood.category);
      const revenue = Math.round(items.reduce((sum, p) => sum + p.revenue, 0) * 100) / 100;
      const units = items.reduce((sum, p) => sum + p.units, 0);
      return reply(
        items.length === 0
          ? [`${understood.category}, ${sales.label.toLowerCase()}: no sales recorded.`]
          : [
              `${understood.category}, ${sales.label.toLowerCase()}: ${rupees(revenue)} revenue, ${count(units, "unit")} sold.`,
              ...items.slice(0, 10).map(sellerLine),
            ],
      );
    }
    case "product":
      return reply(
        understood.products
          .slice(0, 5)
          .map((p) =>
            isService(p)
              ? `${p.name} (${p.category}): service. Price ${rupees(p.price)}.`
              : `${p.name} (${p.category}): ${describeStock(p)}. Price ${rupees(p.price)}, stock worth ${rupees(p.price * p.quantity)}.`,
          ),
        understood.advice || understood.products.some((p) => !isService(p) && p.quantity <= thresholdOf(p)),
      );
    case "categoryDetail": {
      const items = products.filter((p) => p.category === understood.category);
      const total = metrics.categories.find((c) => c.category === understood.category);
      return reply([
        total
          ? `${total.category}: ${count(total.products, "product")}, ${count(total.units, "unit")}, worth ${rupees(total.stockValue)}.`
          : `${understood.category}: ${count(items.length, "service")}.`,
        ...items.slice(0, 10).map((p) => `- ${p.name}: ${describeStock(p)}`),
      ]);
    }
    case "restock":
      return reply(restockLines(metrics), metrics.totals.low + metrics.totals.out > 0);
    case "price": {
      const sorted = [...products].sort((a, b) => b.price - a.price);
      const highest = sorted[0];
      const lowest = sorted.at(-1);
      return reply([
        `Highest price: ${highest.name} at ${rupees(highest.price)}.`,
        `Lowest price: ${lowest.name} at ${rupees(lowest.price)}.`,
      ]);
    }
    case "category":
      if (metrics.totals.products === 0) {
        return reply(["Your categories:", ...[...new Set(products.map((p) => p.category))].map((name) => `- ${name}`)]);
      }
      return reply([
        "Stock value by category:",
        ...metrics.categories
          .slice(0, 10)
          .map((c) => `- ${c.category}: ${rupees(c.stockValue)}, ${count(c.products, "product")}, ${count(c.units, "unit")}`),
      ]);
    case "value":
      if (metrics.totals.products === 0) return reply(["You have no stocked products, so there is no stock value."]);
      return reply([
        `Your stock is worth ${rupees(metrics.totals.stockValue)} at selling price. Highest first:`,
        ...metrics.topByStockValue.slice(0, 5).map((p) => `- ${p.name}: ${rupees(p.stockValue)}`),
      ]);
    case "count":
      return reply([
        metrics.totals.services > 0
          ? `You have ${count(metrics.totals.products, "product")} and ${count(metrics.totals.services, "service")}.`
          : `You have ${count(metrics.totals.products, "product")} and ${count(metrics.totals.units, "unit")} in stock.`,
        ...products.slice(0, 10).map((p) => `- ${p.name}: ${describeStock(p)}`),
        ...(products.length > 10 ? ["Showing the first 10. See Products for the full list."] : []),
      ]);
    case "advice":
      return reply(
        [
          advice?.ideas.length > 0
            ? "From your own figures, most important first:"
            : "Your figures don't point to a clear idea for this yet. Keep recording sales, cost prices and expenses, and ideas appear as patterns show up.",
        ],
        true,
      );
    default:
      return reply(overviewLines(metrics), true);
  }
}

// These say what the question is about, even when a product's name has them.
const KEEP = /^(members?|memberships?|plans?|service|delivery|stock)$/;

// Swaps names for ITEM and PERSON, the words the example questions use, so any shop's
// products are understood the same way: "how much milk is left" becomes "how much ITEM is left".
function hideNames(question, products, employees) {
  const words = normalise(question).split(" ");
  let matched = products.filter((product) => mentions(words, product.name));
  if (matched.length === 0) matched = products.filter((product) => partlyMentions(words, product.name));

  const hide = (text, names, label) => {
    const parts = names
      .flatMap((name) => normalise(name).split(" "))
      .filter((part) => part.length >= 3 && !/^\d/.test(part) && !KEEP.test(part) && !hasMeaning(part));
    return text
      .split(" ")
      .map((word) => (parts.some((part) => word === part || word.startsWith(part)) ? label : word))
      .join(" ");
  };
  const people = employees.filter((employee) => mentionsPerson(words, employee.name));
  const withoutItems = hide(words.join(" "), matched.map((product) => product.name), "ITEM");
  const hidden = hide(withoutItems, people.map((person) => person.name), "PERSON");
  return hidden.replace(/\b(ITEM)( ITEM)+\b/g, "ITEM").replace(/\b(PERSON)( PERSON)+\b/g, "PERSON");
}

module.exports = { rupees, briefingLines, asksAboutTables, hideNames, understand, analyse };
