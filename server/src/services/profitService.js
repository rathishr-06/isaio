const { roundMoney } = require("../utils/shopTime");

// Buying stock is not deducted as an expense: its cost is already counted when the
// goods are sold. Deducting both would count the same money twice.
const STOCK_PURCHASE = "Stock purchase";

// Gross profit = revenue - cost of what was sold.  Net profit = gross profit - other expenses.
// If something was sold without a known cost, no profit figure is given at all.
function buildProfit(sales, expenses) {
  const stockPurchases = expenses.byCategory.find((row) => row.category === STOCK_PURCHASE)?.total || 0;
  const operatingExpenses = roundMoney(expenses.total - stockPurchases);
  const missingCost = sales.byProduct.filter((row) => row.profit === null).map((row) => row.name);
  const complete = missingCost.length === 0;
  const costOfGoods = roundMoney(sales.byProduct.reduce((sum, row) => sum + row.cost, 0));
  const grossProfit = roundMoney(sales.revenue - costOfGoods);

  return {
    label: sales.label,
    revenue: sales.revenue,
    operatingExpenses,
    stockPurchases,
    complete,
    missingCost,
    costOfGoods: complete ? costOfGoods : null,
    grossProfit: complete ? grossProfit : null,
    netProfit: complete ? roundMoney(grossProfit - operatingExpenses) : null,
  };
}

module.exports = { STOCK_PURCHASE, buildProfit };
