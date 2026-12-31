// What each kind of business sees on its dashboard, most important first.
// `stats`: the first four that apply are shown. `panels`: shown in this order, two to a row.
// A panel that needs a switched-off module, or stock the business doesn't have, is left out.
// The keys are explained in pages/Dashboard.jsx. `words` renames things for that business.
const DASHBOARDS = {
  "Retail shop": {
    intro: "What earns, what sits on the shelf, and your profit",
    stats: ["revenueMonth", "profit", "averageBill", "idle", "revenueToday"],
    panels: ["earners", "idle", "trend", "profit", "categories", "restock"],
    questions: ["What are my top selling products?", "What is my profit this month?", "What are the risks in my business?"],
  },
  Clinic: {
    intro: "Appointments, billing, medical stock and clinic costs",
    stats: ["appointmentsToday", "waitingNow", "revenueToday", "revenueMonth", "billsToday", "expensesMonth"],
    panels: ["appointments", "hours", "split", "top", "expenses", "trend", "profit", "restock", "staff"],
    words: { bill: ["bill", "bills"], top: "Most billed this month", split: "Services and medical items", restock: "Medical items to restock" },
    questions: ["How many appointments today?", "What is my revenue this month?", "What are my major expenses?"],
  },
  Gym: {
    intro: "Fees collected, trainers and running costs",
    stats: ["revenueMonth", "activeMembers", "endingMembers", "profit", "billsToday", "expensesMonth"],
    panels: ["renewals", "top", "trend", "staff", "expenses", "profit", "split"],
    words: {
      revenue: "Collected",
      bill: ["payment", "payments"],
      top: "What members paid for this month",
      staff: "Collected by staff",
      split: "Services and items sold",
    },
    questions: ["Whose membership ends this week?", "What is my profit this month?", "What are my major expenses?"],
  },
  Supermarket: {
    intro: "Billing, busy hours and what is about to run out",
    stats: ["revenueToday", "billsToday", "averageBill", "restock", "profit"],
    panels: ["running", "hours", "categories", "top", "trend", "profit", "stockValue"],
    words: { bill: ["bill", "bills"], categories: "Sales by department" },
    questions: ["What should I do today?", "What should I order, and how much?", "What are the risks in my business?"],
  },
  "Grocery store": {
    intro: "Daily sales, what to buy next and stock that isn't moving",
    stats: ["revenueToday", "running", "restock", "profit", "revenueMonth"],
    panels: ["running", "restock", "top", "idle", "trend", "profit"],
    words: { running: "Buy these first" },
    questions: ["What should I order, and how much?", "What are my top selling products?", "What is my profit this month?"],
  },
  Pharmacy: {
    intro: "Medicine stock first, then billing and profit",
    stats: ["outOfStock", "running", "stockValue", "revenueToday", "billsToday"],
    panels: ["restock", "running", "idle", "categories", "trend", "profit"],
    words: {
      bill: ["bill", "bills"],
      restock: "Medicines low or out of stock",
      running: "Medicines running out soon",
      idle: "Medicines not sold in 30 days",
      categories: "Sales by medicine type",
    },
    questions: ["What should I order, and how much?", "What is my stock value?", "What is my profit this month?"],
  },
  Restaurant: {
    intro: "Open tables, rush hours, best dishes and food costs",
    stats: ["revenueToday", "openOrders", "averageBill", "costPercent", "billsToday", "profit"],
    panels: ["orders", "hours", "top", "categories", "expenses", "earners", "staff", "trend", "profit", "restock"],
    words: {
      bill: ["bill", "bills"],
      top: "Best-selling dishes this month",
      hours: "Rush hours",
      categories: "Sales by menu section",
      earners: "Dishes that earn the most",
      costPercent: "Food cost",
    },
    questions: ["How many tables are busy?", "What are my top selling products?", "What is my profit this month?"],
  },
  Other: {
    intro: "Your sales, expenses and stock right now",
    stats: ["revenueToday", "revenueMonth", "profit", "restock", "expensesMonth"],
    panels: ["trend", "profit", "top", "restock", "expenses", "stockValue"],
    questions: ["What should I do today?", "What are my major expenses?", "What are the risks in my business?"],
  },
};

const WORDS = {
  revenue: "Revenue",
  bill: ["sale", "sales"],
  costPercent: "Cost of items sold",
  top: "Top sellers this month",
  earners: "What earns you the most",
  idle: "Not sold in 30 days",
  running: "Running out soon",
  restock: "Needs restocking",
  categories: "Sales by category",
  hours: "Busiest hours",
  split: "Services and products",
  staff: "Sales by staff",
  expenses: "Where the money goes",
  stockValue: "Stock value by category",
};

export function dashboardFor(business) {
  const config = DASHBOARDS[business.type] || DASHBOARDS.Other;
  return { ...config, words: { ...WORDS, ...config.words } };
}
