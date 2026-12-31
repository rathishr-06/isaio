import { formatMoney } from "../format";

export default function ProfitStatement({ profit, onNavigate }) {
  const { complete, missingCost } = profit;

  return (
    <section className="panel">
      <header>
        <h2>Profit this month</h2>
      </header>
      {complete ? (
        <dl className="statement">
          <div>
            <dt>Revenue</dt>
            <dd>{formatMoney(profit.revenue)}</dd>
          </div>
          <div>
            <dt>Cost of items sold</dt>
            <dd>−{formatMoney(profit.costOfGoods)}</dd>
          </div>
          <div className="subtotal">
            <dt>Gross profit</dt>
            <dd>{formatMoney(profit.grossProfit)}</dd>
          </div>
          <div>
            <dt>Expenses</dt>
            <dd>−{formatMoney(profit.operatingExpenses)}</dd>
          </div>
          <div className={`total ${profit.netProfit < 0 ? "loss" : ""}`}>
            <dt>{profit.netProfit < 0 ? "Net loss" : "Net profit"}</dt>
            <dd>{formatMoney(Math.abs(profit.netProfit))}</dd>
          </div>
        </dl>
      ) : (
        <>
          <p>
            Profit can't be calculated yet. No cost price is set for {missingCost.slice(0, 3).join(", ")}
            {missingCost.length > 3 && ` and ${missingCost.length - 3} more`}.
          </p>
          <button type="button" className="button secondary spaced-top" onClick={() => onNavigate("Products")}>
            Add cost prices
          </button>
        </>
      )}
      {profit.stockPurchases > 0 && (
        <p className="footnote">
          {formatMoney(profit.stockPurchases)} of stock purchases is left out. That cost counts when the items sell.
        </p>
      )}
    </section>
  );
}
