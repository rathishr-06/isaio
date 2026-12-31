import { useState } from "react";
import { receivePurchase } from "../api";
import { formatMoney, formatNumber } from "../format";
import { useMenu } from "../navigation";
import { ErrorNotice } from "./ui";

// Records what really arrived. Only this adds the order to stock.
export default function ReceiveOrder({ order, products, onReceived, onCancel }) {
  const hasExpenses = useMenu().has("Expenses");
  const [lines, setLines] = useState(() =>
    order.items.map((item) => ({ ...item, arrived: String(item.ordered), cost: item.unitCost == null ? "" : String(item.unitCost) })),
  );
  const [updateCosts, setUpdateCosts] = useState(true);
  const [addExpense, setAddExpense] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const edit = (line, key, value) => setLines(lines.map((other) => (other === line ? { ...line, [key]: value } : other)));
  const came = lines.filter((line) => Number(line.arrived) > 0);
  const total = Math.round(came.reduce((sum, line) => sum + Number(line.arrived) * Number(line.cost), 0) * 100) / 100;
  const newCosts = came.filter((line) => {
    const product = products.find((p) => p._id === line.product);
    return line.cost !== "" && product && product.costPrice !== Number(line.cost);
  });

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const items = lines.map((line) => ({ productId: line.product, quantity: Number(line.arrived), unitCost: line.cost === "" ? null : Number(line.cost) }));
      onReceived(
        await receivePurchase(order._id, { items, updateCosts: updateCosts && newCosts.length > 0, addExpense: hasExpenses && addExpense }),
      );
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form className="order-form" onSubmit={handleSubmit}>
      <h3>What arrived?</h3>
      <ul className="order-lines">
        {lines.map((line) => (
          <li key={line.product}>
            <div>
              <strong>{line.name}</strong>
              <span className="sub">{formatNumber(line.ordered)} ordered</span>
            </div>
            <label>
              Arrived
              <input required type="number" min="0" step="1" value={line.arrived} onChange={(event) => edit(line, "arrived", event.target.value)} />
            </label>
            <label>
              Cost each (₹)
              <input required={Number(line.arrived) > 0} type="number" min="0" step="0.01" value={line.cost} onChange={(event) => edit(line, "cost", event.target.value)} />
            </label>
          </li>
        ))}
      </ul>
      <p className="order-sum">
        Total <strong>{formatMoney(total)}</strong>
      </p>
      {newCosts.length > 0 && (
        <label className="tick">
          <input type="checkbox" checked={updateCosts} onChange={(event) => setUpdateCosts(event.target.checked)} />
          Use the new cost for future sales of {newCosts.map((line) => line.name).join(", ")}
        </label>
      )}
      {hasExpenses && (
        <label className="tick">
          <input type="checkbox" checked={addExpense} onChange={(event) => setAddExpense(event.target.checked)} />
          Also add this total to Expenses, dated today
        </label>
      )}
      <p className="hint">This closes the order. If more comes later, make a new order for it.</p>
      {error && <ErrorNotice message={error} />}
      <div className="form-actions">
        <button type="submit" className="button" disabled={saving || came.length === 0}>
          {saving ? "Adding…" : "Add to stock"}
        </button>
        <button type="button" className="button secondary" disabled={saving} onClick={onCancel}>
          Not yet
        </button>
      </div>
    </form>
  );
}
