import { useState } from "react";
import { createOrder } from "../api";
import { formatMoney, formatNumber } from "../format";
import { ErrorNotice } from "./ui";

const toLine = (product, quantity = "") => ({ product, quantity: String(quantity), cost: product.costPrice == null ? "" : String(product.costPrice) });
const lineTotal = (line) => Math.round(Number(line.quantity) * Number(line.cost) * 100) / 100;

// `start` holds products and units suggested by the planner.
export default function NewOrder({ suppliers, products, start, today, onSaved, onCancel }) {
  const [supplierId, setSupplierId] = useState(suppliers.length === 1 ? suppliers[0]._id : "");
  const [lines, setLines] = useState(() =>
    start.flatMap(({ productId, quantity }) => {
      const product = products.find((p) => p._id === productId);
      return product ? [toLine(product, quantity)] : [];
    }),
  );
  const [expectedOn, setExpectedOn] = useState("");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // A changed order is a different order, so it gets a new ID.
  function change(update) {
    update();
    setRequestId(crypto.randomUUID());
    setError("");
  }
  const edit = (line, key, value) => change(() => setLines(lines.map((other) => (other === line ? { ...line, [key]: value } : other))));

  const unused = products.filter((product) => !lines.some((line) => line.product._id === product._id));
  const missingCost = lines.some((line) => line.cost === "");
  const total = Math.round(lines.reduce((sum, line) => sum + lineTotal(line), 0) * 100) / 100;

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const items = lines.map((line) => ({
        productId: line.product._id,
        quantity: Number(line.quantity),
        unitCost: line.cost === "" ? null : Number(line.cost),
      }));
      onSaved(await createOrder({ requestId, supplierId, expectedOn, items }));
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form className="order-form" onSubmit={handleSubmit}>
      <h3>New order</h3>
      <div className="order-fields">
        <label>
          Supplier
          <select required value={supplierId} onChange={(event) => change(() => setSupplierId(event.target.value))}>
            <option value="">Choose a supplier</option>
            {suppliers.map((supplier) => (
              <option key={supplier._id} value={supplier._id}>
                {supplier.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Expected on (optional)
          <input type="date" min={today} value={expectedOn} onChange={(event) => change(() => setExpectedOn(event.target.value))} />
        </label>
        <label>
          Add a product
          <select
            value=""
            disabled={unused.length === 0}
            onChange={(event) => {
              const product = products.find((p) => p._id === event.target.value);
              if (product) change(() => setLines([...lines, toLine(product)]));
            }}
          >
            <option value="">{unused.length === 0 ? "No more products" : "Choose a product"}</option>
            {unused.map((product) => (
              <option key={product._id} value={product._id}>
                {product.name} ({formatNumber(product.quantity)} left)
              </option>
            ))}
          </select>
        </label>
      </div>
      {start.length > 0 && <p className="hint">Suggested by your planner. Remove what this supplier doesn't sell.</p>}
      {lines.length > 0 && (
        <ul className="order-lines">
          {lines.map((line) => (
            <li key={line.product._id}>
              <strong>{line.product.name}</strong>
              <label>
                Units
                <input required type="number" min="1" step="1" value={line.quantity} onChange={(event) => edit(line, "quantity", event.target.value)} />
              </label>
              <label>
                Cost each (₹)
                <input type="number" min="0" step="0.01" placeholder="Not known" value={line.cost} onChange={(event) => edit(line, "cost", event.target.value)} />
              </label>
              <button type="button" className="link" aria-label={`Remove ${line.product.name}`} onClick={() => change(() => setLines(lines.filter((other) => other !== line)))}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {lines.length > 0 && (
        <p className="order-sum">
          Total <strong>{missingCost ? "Needs every cost" : formatMoney(total)}</strong>
        </p>
      )}
      <p className="hint">Saving doesn't message the supplier. Copy the saved order and send it to them.</p>
      {error && <ErrorNotice message={error} />}
      <div className="form-actions">
        <button type="submit" className="button" disabled={saving || lines.length === 0}>
          {saving ? "Saving…" : "Save order"}
        </button>
        <button type="button" className="button secondary" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
