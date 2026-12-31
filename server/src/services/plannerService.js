const mongoose = require("mongoose");
const Product = require("../models/Product");
const { summarise } = require("./salesReportService");
const { loadOnOrder } = require("./supplierService");
const { summariseExpenses } = require("./expenseService");
const { buildProfit } = require("./profitService");
const { findRisks, getBriefing } = require("./brainService");
const { dayKey, roundMoney, startOfDay } = require("../utils/shopTime");

const { briefingLines } = require("./questionService");

const DAY_MS = 24 * 60 * 60 * 1000;
const HISTORY_DAYS = 30;
// Fewer days or sales than this says too little about how fast something sells.
const MIN_DAYS = 7;
const MIN_SALES = 3;
const SOON_DAYS = 7;
const COVER_DAYS = [7, 14, 30];
const DEFAULT_COVER = 14;
const DEFAULT_THRESHOLD = 10;
const MAX_ACTIONS = 5;

const isStocked = (product) => product.type !== "service";
const plural = (value, word) => `${value} ${word}${value === 1 ? "" : "s"}`;

// How many of the last 30 days a product has been on sale
function daysOnSale(product, now) {
  if (!product.createdAt) return HISTORY_DAYS;
  const started = startOfDay(dayKey(new Date(product.createdAt)));
  const days = Math.round((startOfDay(dayKey(now)) - started) / DAY_MS) + 1;
  return Math.min(HISTORY_DAYS, Math.max(1, days));
}

// How long each product lasts at its recent selling speed, and how much to order.
function buildForecast(products, sales, cover = DEFAULT_COVER, now = new Date()) {
  const sold = new Map(sales.byProduct.map((row) => [row.productId, row]));

  const items = products.filter(isStocked).map((product) => {
    const row = sold.get(String(product._id));
    const days = daysOnSale(product, now);
    const units = row?.units || 0;
    const threshold = product.lowStockThreshold ?? DEFAULT_THRESHOLD;
    const onOrder = product.onOrder || 0; // already ordered, not here yet
    const known = days >= MIN_DAYS && (row?.orders || 0) >= MIN_SALES;
    const perDay = known ? units / days : null;
    const daysLeft = known ? Math.floor(product.quantity / perDay) : null;
    // Enough for the chosen days, and still at the low-stock limit at the end of them.
    const order = known ? Math.max(0, Math.ceil(perDay * cover + threshold - product.quantity - onOrder)) : null;

    return {
      productId: String(product._id),
      name: product.name,
      category: product.category,
      price: product.price,
      quantity: product.quantity,
      threshold,
      unitsSold: units,
      days,
      perDay: known ? Math.round(perDay * 10) / 10 : null,
      daysLeft,
      runsOutOn: known && product.quantity > 0 ? dayKey(new Date(now.getTime() + daysLeft * DAY_MS)) : null,
      onOrder,
      order,
      orderCost: order === null || product.costPrice == null ? null : roundMoney(order * product.costPrice),
      status: product.quantity <= 0 ? "out" : !known ? "unknown" : daysLeft <= SOON_DAYS ? "soon" : "fine",
      // Sales that can't happen in the next week because the shelf is empty
      atRisk: known ? roundMoney(Math.max(0, perDay * SOON_DAYS - product.quantity) * product.price) : 0,
    };
  });

  const rank = { out: 0, soon: 1, fine: 2, unknown: 3 };
  items.sort((a, b) => rank[a.status] - rank[b.status] || (a.daysLeft ?? 0) - (b.daysLeft ?? 0) || a.name.localeCompare(b.name));
  const toOrder = items.filter((item) => item.order > 0);
  return {
    cover,
    items,
    orderCost: roundMoney(toOrder.reduce((sum, item) => sum + (item.orderCost || 0), 0)),
    ordersWithoutCost: toOrder.filter((item) => item.orderCost === null).map((item) => item.name),
  };
}

// What a new price does to gross profit, compared with recent sales at today's price.
// It does not guess how customers react. It shows how many sales can be lost, or are needed.
function buildWhatIf(product, sales, newPrice, volumeChange = 0, now = new Date()) {
  const units = sales.byProduct.find((row) => row.productId === String(product._id))?.units || 0;
  const base = {
    productId: String(product._id),
    name: product.name,
    price: product.price,
    newPrice,
    costPrice: product.costPrice ?? null,
    days: daysOnSale(product, now),
    units,
    volumeChange,
  };
  if (base.costPrice === null) return { ...base, status: "noCost" };

  const margin = roundMoney(product.price - product.costPrice);
  const newMargin = roundMoney(newPrice - product.costPrice);
  if (units === 0) return { ...base, status: "noSales", margin, newMargin };

  const profit = roundMoney(units * margin);
  const newUnits = Math.round(units * (1 + volumeChange / 100));
  const newProfit = roundMoney(newUnits * newMargin);
  return {
    ...base,
    status: "ok",
    margin,
    newMargin,
    profit,
    newUnits,
    newProfit,
    difference: roundMoney(newProfit - profit),
    // Fewest sales that earn at least today's profit. null when each sale would earn nothing.
    breakEvenUnits: newMargin <= 0 ? null : Math.max(0, Math.ceil(roundMoney(profit / newMargin))),
  };
}

// In stock and on sale for 30 days without a sale. Valued at cost, or at selling price if no cost is set.
function findIdle(forecast, products) {
  const costs = new Map(products.map((product) => [String(product._id), product.costPrice ?? null]));
  return forecast.items
    .filter((item) => item.days >= HISTORY_DAYS && item.unitsSold === 0 && item.quantity > 0)
    .map((item) => {
      const cost = costs.get(item.productId);
      return { ...item, tiedUp: item.quantity * (cost ?? item.price), atCost: cost !== null };
    })
    .sort((a, b) => b.tiedUp - a.tiedUp);
}

// The few things most worth doing now. Those losing money come first, largest amount first.
function buildPlan({ products, forecast, sales, monthSales, previousSales, monthExpenses, previousExpenses, profit }) {
  const actions = [];
  const add = (action) => actions.push({ amount: 0, ...action });
  const names = (list, describe) =>
    list.slice(0, 3).map(describe).join(", ") + (list.length > 3 ? ` and ${list.length - 3} more` : "");
  const sold = new Map(sales.byProduct.map((row) => [row.productId, row]));

  const urgent = forecast.items.filter((item) => (item.status === "soon" && !item.onOrder) || (["soon", "out"].includes(item.status) && item.order > 0));
  if (urgent.length > 0) {
    add({
      id: "order",
      level: 1,
      page: "Planner",
      title: `Order ${plural(urgent.length, "product")} before sales are lost`,
      detail: names(urgent, (i) => `${i.name} (${i.status === "out" ? "out of stock" : i.daysLeft === 0 ? "ends today" : `${plural(i.daysLeft, "day")} left`})`),
      amount: roundMoney(urgent.reduce((sum, item) => sum + item.atRisk, 0)),
      amountLabel: "sales at risk in 7 days",
    });
  }

  const belowCost = products
    .filter((p) => p.costPrice != null && p.price < p.costPrice && sold.has(String(p._id)))
    .map((p) => ({ name: p.name, loss: (p.costPrice - p.price) * sold.get(String(p._id)).units }));
  if (belowCost.length > 0) {
    add({
      id: "belowCost",
      level: 1,
      page: "Planner",
      title: `Raise the price of ${plural(belowCost.length, "item")} selling below cost`,
      detail: names(belowCost, (item) => item.name),
      amount: roundMoney(belowCost.reduce((sum, item) => sum + item.loss, 0)),
      amountLabel: "lost in 30 days",
    });
  }

  // Compared over the same number of days. Stock purchases rise with sales, so they are left out.
  const rises = monthExpenses.byCategory
    .filter((row) => row.category !== "Stock purchase")
    .map((row) => ({ ...row, before: previousExpenses.byCategory.find((p) => p.category === row.category)?.total || 0 }))
    .filter((row) => row.before > 0 && row.total - row.before >= 100 && row.total >= row.before * 1.2)
    .sort((a, b) => b.total - b.before - (a.total - a.before));
  if (rises.length > 0) {
    const top = rises[0];
    add({
      id: "expense",
      level: 1,
      page: "Expenses",
      title: `Check why ${top.category} costs more`,
      detail: `Up ${Math.round(((top.total - top.before) / top.before) * 100)}% compared with ${previousExpenses.label}`,
      amount: roundMoney(top.total - top.before),
      amountLabel: "more this month",
    });
  }

  const drop = roundMoney(previousSales.revenue - monthSales.revenue);
  if (previousSales.revenue > 0 && drop >= previousSales.revenue * 0.1) {
    add({
      id: "revenue",
      level: 2,
      page: "Sales",
      title: "Win back sales",
      detail: `Revenue is down ${Math.round((drop / previousSales.revenue) * 100)}% compared with ${previousSales.label}`,
      amount: drop,
      amountLabel: "less this month",
    });
  }

  const idle = findIdle(forecast, products);
  if (idle.length > 0) {
    add({
      id: "idle",
      level: 2,
      page: "Planner",
      title: `Clear ${plural(idle.length, "product")} with no sales in 30 days`,
      detail: names(idle, (item) => item.name),
      amount: roundMoney(idle.reduce((sum, item) => sum + item.tiedUp, 0)),
      amountLabel: "tied up in stock",
    });
  }

  // Low by its own limit, but without enough sales to forecast
  const low = forecast.items.filter(
    (item) => !urgent.includes(item) && item.quantity <= item.threshold && item.perDay === null,
  );
  if (low.length > 0) {
    add({
      id: "low",
      level: 3,
      page: "Inventory",
      title: `Check stock of ${plural(low.length, "product")}`,
      detail: names(low, (item) => `${item.name} (${item.quantity} left)`),
    });
  }

  if (!profit.complete) {
    add({
      id: "cost",
      level: 3,
      page: "Products",
      title: "Add missing cost prices",
      detail: `Profit can't be calculated without them: ${names(profit.missingCost, (name) => name)}`,
    });
  }

  return actions.sort((a, b) => a.level - b.level || b.amount - a.amount).slice(0, MAX_ACTIONS);
}

async function loadProducts() {
  const [products, onOrder] = await Promise.all([
    Product.find().select("name type category price costPrice quantity lowStockThreshold createdAt").sort({ name: 1 }).lean(),
    loadOnOrder(),
  ]);
  return products.map((product) => ({ ...product, onOrder: onOrder.get(String(product._id)) || 0 }));
}

// The figures that the plan, the risks and the ideas are all worked out from
async function loadFacts() {
  const [products, sales, monthSales, previousSales, monthExpenses, previousExpenses] = await Promise.all([
    loadProducts(),
    summarise("last30"),
    summarise("month"),
    summarise("lastMonthSoFar"),
    summariseExpenses("month"),
    summariseExpenses("lastMonthSoFar"),
  ]);
  return {
    products,
    forecast: buildForecast(products, sales),
    sales,
    monthSales,
    previousSales,
    monthExpenses,
    previousExpenses,
    profit: buildProfit(monthSales, monthExpenses),
  };
}

async function getPlanner(cover = DEFAULT_COVER) {
  // The plan and risks always use the standard period, so changing the order list never changes them.
  const facts = await loadFacts();
  const { products, sales } = facts;
  const risks = findRisks(facts);
  const briefing = await getBriefing(risks, sales);
  return {
    plan: buildPlan(facts),
    risks,
    briefing: { ...briefing, lines: briefingLines(briefing) },
    forecast: cover === DEFAULT_COVER ? facts.forecast : buildForecast(products, sales, cover),
    items: products.map(({ _id, name, type, price, costPrice }) => ({ _id, name, type, price, costPrice })),
  };
}

async function getWhatIf(productId, newPrice, volumeChange) {
  if (!mongoose.isObjectIdOrHexString(productId)) return null;
  const [product, sales] = await Promise.all([Product.findById(productId).lean(), summarise("last30")]);
  return product && buildWhatIf(product, sales, newPrice, volumeChange);
}

module.exports = { COVER_DAYS, DEFAULT_COVER, buildForecast, findIdle, buildWhatIf, buildPlan, loadFacts, getPlanner, getWhatIf };
