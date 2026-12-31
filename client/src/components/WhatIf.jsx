import { useEffect, useState } from "react";
import { useMenu } from "../navigation";
import { getWhatIf, setProductPrice } from "../api";
import { formatMoney, formatNumber } from "../format";
import { EmptyState, ErrorNotice } from "./ui";

const signed = (value) => (value < 0 ? `−${formatMoney(-value)}` : formatMoney(value));

function Verdict({ result }) {
  const { units, breakEvenUnits, newPrice, price } = result;
  if (newPrice === price) return "This is today's price. Change it to compare.";
  if (breakEvenUnits === null) return "The new price isn't above the cost, so every sale would earn nothing or lose money.";
  if (result.profit <= 0) {
    return `Today's price earns nothing or loses money. The new price earns ${formatMoney(result.newMargin)} on each sale.`;
  }
  if (breakEvenUnits > units) {
    return `You need ${formatNumber(breakEvenUnits - units)} more sales in ${result.days} days to earn the same as now.`;
  }
  if (breakEvenUnits === units) return "Losing even one sale would earn less than now.";
  return `You can lose up to ${formatNumber(units - breakEvenUnits)} of ${formatNumber(units)} sales and still earn as much as now.`;
}

export default function WhatIf({ items, onPriceChanged, notify }) {
  const menu = useMenu();
  const [productId, setProductId] = useState("");
  const [price, setPrice] = useState("");
  const [change, setChange] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const ready = productId !== "" && price !== "";

  useEffect(() => {
    if (!ready) return undefined;
    let current = true;
    // Waits for a pause in typing or sliding.
    const timer = setTimeout(() => {
      getWhatIf(productId, price, change)
        .then((data) => {
          if (!current) return;
          setResult(data);
          setError("");
        })
        .catch((err) => {
          if (!current) return;
          setResult(null);
          setError(err.message);
        });
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [ready, productId, price, change]);

  function choose(event) {
    const item = items.find((other) => other._id === event.target.value);
    setProductId(event.target.value);
    setPrice(item ? String(item.price) : "");
    setChange(0);
    setResult(null);
    setError("");
  }

  async function applyPrice() {
    setSaving(true);
    try {
      await setProductPrice(result.productId, result.newPrice);
      notify(`${result.name} now costs ${formatMoney(result.newPrice)}`);
      setResult(await getWhatIf(result.productId, result.newPrice, change));
      setError("");
      onPriceChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const shown = ready ? result : null;

  return (
    <section className="panel" id="what-if">
      <header>
        <h2>What if I change a price?</h2>
        <p>See the effect on profit first. Nothing changes until you choose to use the price.</p>
      </header>
      {items.length === 0 ? (
        <EmptyState title="Nothing to try yet">Add products or services first.</EmptyState>
      ) : (
        <div className="what-if">
          <div className="stacked-form">
            <label>
              Product or service
              <select value={productId} onChange={choose}>
                <option value="">Choose an item</option>
                {items.map((item) => (
                  <option key={item._id} value={item._id}>
                    {item.name}, {formatMoney(item.price)}
                  </option>
                ))}
              </select>
            </label>
            {productId && (
              <>
                <label>
                  New price (₹)
                  <input type="number" min="0" step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} />
                </label>
                <label>
                  If sales change by {change > 0 ? "+" : ""}
                  {change}%
                  <input
                    type="range"
                    min="-50"
                    max="50"
                    step="5"
                    value={change}
                    aria-valuetext={`${change} percent`}
                    onChange={(event) => setChange(Number(event.target.value))}
                  />
                  <small>Your own guess of how customers will react.</small>
                </label>
              </>
            )}
          </div>

          <div className="what-if-result" aria-live="polite">
            {error && <ErrorNotice message={error} />}
            {!shown && !error && <p className="hint">Choose an item to see its profit now and at a new price.</p>}
            {shown?.status === "noCost" && <p>Add a cost price for {shown.name} on the {menu.label("Products")} page first.</p>}
            {shown?.status === "noSales" && (
              <p>
                Each sale would earn {signed(shown.newMargin)}, now {signed(shown.margin)}. There are no sales in the last{" "}
                {shown.days} days to compare with.
              </p>
            )}
            {shown?.status === "ok" && (
              <>
                <h3>
                  Gross profit from {shown.name}, last {shown.days} days
                </h3>
                <dl className="statement">
                  <div>
                    <dt>
                      Now, {formatNumber(shown.units)} sold at {formatMoney(shown.price)}
                    </dt>
                    <dd>{signed(shown.profit)}</dd>
                  </div>
                  <div>
                    <dt>
                      Then, {formatNumber(shown.newUnits)} sold at {formatMoney(shown.newPrice)}
                    </dt>
                    <dd>{signed(shown.newProfit)}</dd>
                  </div>
                  <div className={`total ${shown.difference < 0 ? "loss" : ""}`}>
                    <dt>{shown.difference < 0 ? "You earn less" : shown.difference > 0 ? "You earn more" : "No change"}</dt>
                    <dd>{formatMoney(Math.abs(shown.difference))}</dd>
                  </div>
                </dl>
                <p className="verdict">
                  <Verdict result={shown} />
                </p>
              </>
            )}
            {shown && shown.newPrice !== shown.price && Number(price) === shown.newPrice && (
              <button type="button" className="button use-price" disabled={saving} onClick={applyPrice}>
                {saving ? "Saving" : `Change the price to ${formatMoney(shown.newPrice)}`}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
