const Product = require("../models/Product");
const Sale = require("../models/Sale");
const { summarise } = require("./salesReportService");
const { summariseStaff } = require("./employeeService");
const { buildForecast, findIdle } = require("./plannerService");
const { periodRange, roundMoney } = require("../utils/shopTime");
const { summariseMembers } = require("./subscriptionService");
const { summariseOpenOrders } = require("./orderService");
const { summariseAppointments } = require("./appointmentService");
const { hasModule, sellsPlans, takesAppointments } = require("../config/businessTypes");

const TIMEZONE = "Asia/Kolkata";
const LIMIT = 5;
const ratio = (part, whole) => (whole > 0 ? part / whole : null);

// Sales of the last 30 days, split in the ways different kinds of business look at them
async function splitSales(now) {
  const { from } = periodRange("last30", now);
  const [result] = await Sale.aggregate([
    { $match: { cancelledAt: null, soldAt: { $gte: from, $lte: now } } },
    {
      $facet: {
        hours: [
          {
            $group: {
              _id: { $hour: { date: "$soldAt", timezone: TIMEZONE } },
              revenue: { $sum: "$total" },
              sales: { $sum: 1 },
            },
          },
        ],
        categories: [
          { $unwind: "$items" },
          { $group: { _id: "$items.category", revenue: { $sum: "$items.subtotal" }, units: { $sum: "$items.quantity" } } },
          { $sort: { revenue: -1, _id: 1 } },
        ],
        types: [
          { $unwind: "$items" },
          { $group: { _id: "$items.type", revenue: { $sum: "$items.subtotal" }, units: { $sum: "$items.quantity" } } },
        ],
      },
    },
  ]);
  return result;
}

// From the first busy hour to the last, with quiet hours in between shown as zero
function fillHours(rows) {
  if (rows.length === 0) return [];
  const found = new Map(rows.map((row) => [row._id, row]));
  const first = Math.min(...found.keys());
  const last = Math.max(...found.keys());
  return Array.from({ length: last - first + 1 }, (_, i) => ({
    hour: first + i,
    revenue: roundMoney(found.get(first + i)?.revenue || 0),
    sales: found.get(first + i)?.sales || 0,
  }));
}

// The figures that only some kinds of business show. The client picks by business type.
async function getDashboardFigures(business, now = new Date()) {
  const [split, last30, month, previous, products, staff, members, appointments, orders] = await Promise.all([
    splitSales(now),
    summarise("last30", now),
    summarise("month", now),
    summarise("lastMonthSoFar", now),
    Product.find().lean(),
    hasModule(business, "employees") ? summariseStaff("last30", now) : null,
    sellsPlans(business) ? summariseMembers(now) : null,
    takesAppointments(business) ? summariseAppointments(now) : null,
    hasModule(business, "orders") ? summariseOpenOrders() : null,
  ]);
  const typeOf = (type) => split.types.find((row) => row._id === type) || { revenue: 0, units: 0 };
  const idle = findIdle(buildForecast(products, last30, undefined, now), products);
  const costKnown = month.byProduct.every((row) => row.profit !== null);
  const perBill = ratio(month.revenue, month.sales);
  const change = ratio(month.revenue - previous.revenue, previous.revenue);
  const costShare = costKnown ? ratio(month.byProduct.reduce((sum, row) => sum + row.cost, 0), month.revenue) : null;

  return {
    // null means there is nothing to work it out from yet
    averageBill: perBill === null ? null : roundMoney(perBill),
    unitsPerBill: month.sales ? Math.round((month.units / month.sales) * 10) / 10 : null,
    change: change === null ? null : { percent: Math.round(change * 100), against: previous.label },
    costPercent: costShare === null ? null : Math.round(costShare * 100),
    hours: fillHours(split.hours),
    categories: split.categories.slice(0, LIMIT).map((row) => ({ name: row._id, revenue: roundMoney(row.revenue), units: row.units })),
    services: { revenue: roundMoney(typeOf("service").revenue), units: typeOf("service").units },
    goods: { revenue: roundMoney(typeOf("product").revenue), units: typeOf("product").units },
    earners: last30.byProduct
      .filter((row) => row.profit > 0)
      .sort((a, b) => b.profit - a.profit || a.name.localeCompare(b.name))
      .slice(0, LIMIT)
      .map(({ name, profit, units }) => ({ name, profit, units })),
    idle: {
      count: idle.length,
      total: roundMoney(idle.reduce((sum, item) => sum + item.tiedUp, 0)),
      items: idle.slice(0, LIMIT).map(({ name, quantity, tiedUp, atCost }) => ({ name, quantity, tiedUp: roundMoney(tiedUp), atCost })),
    },
    appointments,
    orders,
    members: members && {
      active: members.active,
      ending: members.ending.length,
      expired: members.expired.length,
      toCall: [...members.ending, ...members.expired].slice(0, LIMIT).map(({ name, planName, until, daysLeft }) => ({ name, planName, until, daysLeft })),
    },
    staff: staff && staff.staff.filter((person) => person.sales > 0).slice(0, LIMIT).map(({ name, revenue, sales }) => ({ name, revenue, sales })),
  };
}

module.exports = { getDashboardFigures };
