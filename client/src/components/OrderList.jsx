import { useState } from "react";
import { formatDay, formatMoney, formatNumber } from "../format";
import { useMenu } from "../navigation";
import { EmptyState } from "./ui";

const COVER_DAYS = [7, 14, 30];
const days = (value) => `${formatNumber(value)} ${value === 1 ? "day" : "days"}`;

function Lasts({ item }) {
  if (item.status === "unknown") return <span className="sub">Not enough sales yet</span>;
  if (item.status === "out") return <span className="badge out">Out of stock</span>;
  return (
    <span className={`badge ${item.status === "soon" ? "low" : "healthy"}`}>
      {item.daysLeft === 0 ? "Ends today" : days(item.daysLeft)}
    </span>
  );
}

export default function OrderList({ forecast, cover, onCoverChange, onNavigate, notify }) {
  const canOrder = useMenu().has("Suppliers");
  const [showAll, setShowAll] = useState(false);
  const { items, orderCost, ordersWithoutCost } = forecast;
  const toOrder = items.filter((item) => item.order > 0);
  const visible = showAll ? items : toOrder;
  const unknown = items.filter((item) => item.perDay === null).length;

  async function copyList() {
    // Names and amounts only, so it can go to a supplier without showing your costs.
    const text = ["Order list", ...toOrder.map((item) => `${item.name}: ${item.order}`)].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      notify("Order list copied");
    } catch {
      notify("Couldn't copy. Select the list and copy it instead");
    }
  }

  return (
    <section className="panel">
      <header className="with-action wrap">
        <div>
          <h2>What to order</h2>
          <p>Based on how fast each product sold in the last 30 days.</p>
        </div>
        <div className="header-controls">
          <div className="segmented" role="group" aria-label="Days the order should last">
            {COVER_DAYS.map((value) => (
              <button key={value} type="button" aria-pressed={cover === value} onClick={() => onCoverChange(value)}>
                {value} days
              </button>
            ))}
          </div>
          <button type="button" className={canOrder ? "button secondary" : "button"} disabled={toOrder.length === 0} onClick={copyList}>
            Copy list
          </button>
          {canOrder && (
            <button
              type="button"
              className="button"
              disabled={toOrder.length === 0}
              onClick={() => onNavigate("Suppliers", toOrder.map((item) => ({ productId: item.productId, quantity: item.order })))}
            >
              Make an order
            </button>
          )}
        </div>
      </header>

      {items.length === 0 ? (
        <EmptyState title="No stocked products">Services don't run out, so there is nothing to order.</EmptyState>
      ) : (
        <>
          {visible.length === 0 ? (
            <EmptyState title={unknown === items.length ? "Not enough sales yet" : `Stocked for the next ${cover} days`}>
              {unknown === items.length
                ? "A forecast needs 7 days on sale and 3 sales of a product. Keep recording sales and it appears here."
                : "Nothing needs ordering right now."}
            </EmptyState>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className="num">In stock</th>
                    <th className="num">Sells per day</th>
                    <th>Lasts</th>
                    <th className="num">Order</th>
                    <th className="num">Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((item) => (
                    <tr key={item.productId}>
                      <td className="primary">
                        {item.name}
                        {item.runsOutOn && item.daysLeft <= 60 && <small>Runs out around {formatDay(item.runsOutOn)}</small>}
                      </td>
                      <td className="num">{formatNumber(item.quantity)}</td>
                      <td className="num">{item.perDay === null ? "–" : item.perDay === 0 ? "Under 0.1" : formatNumber(item.perDay)}</td>
                      <td>
                        <Lasts item={item} />
                      </td>
                      <td className="num strong">
                        {item.order === null ? "–" : formatNumber(item.order)}
                        {item.onOrder > 0 && <small className="sub">{formatNumber(item.onOrder)} on the way</small>}
                      </td>
                      <td className="num">{item.orderCost === null ? "–" : formatMoney(item.orderCost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="order-foot">
            <p>
              {toOrder.length > 0 && orderCost > 0 && (
                <>
                  Total cost <strong>{formatMoney(orderCost)}</strong>
                  {ordersWithoutCost.length > 0 && `, without ${ordersWithoutCost.join(", ")}`}.{" "}
                </>
              )}
              An estimate. Festivals and offers can change it.
            </p>
            {items.length > toOrder.length && (
              <button type="button" className="link plain" onClick={() => setShowAll(!showAll)}>
                {showAll ? "Show only what to order" : items.length === 1 ? "Show the product" : `Show all ${items.length} products`}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
