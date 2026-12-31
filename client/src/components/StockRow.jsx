import { useState } from "react";
import { updateStock } from "../api";
import { formatNumber, stockStatus } from "../format";
import { StatusBadge } from "./ui";

// One product with a small form to add or remove units.
export default function StockRow({ product, onUpdated, notify }) {
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const quantity = Number(amount);
  const valid = Number.isInteger(quantity) && quantity > 0;

  // `operation` is "add" or "reduce".
  async function changeStock(operation) {
    setBusy(true);
    setError("");
    try {
      const updated = await updateStock(product._id, operation, quantity, reason);
      onUpdated(updated);
      setAmount("");
      setReason("");
      notify(`${product.name} now has ${formatNumber(updated.quantity)} units`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <tr>
      <td className="primary">
        {product.name}
        <small>{product.category}</small>
      </td>
      <td className="num">{formatNumber(product.quantity)}</td>
      <td className="num">{formatNumber(product.lowStockThreshold)}</td>
      <td>
        <StatusBadge status={stockStatus(product)} />
      </td>
      <td>
        <div className="stock-edit">
          <input
            type="number"
            min="1"
            step="1"
            placeholder="Units"
            aria-label={`Units to add or remove for ${product.name}`}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
          <input
            className="reason"
            maxLength={200}
            placeholder="Reason (optional)"
            aria-label={`Reason for changing ${product.name} stock`}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <button type="button" className="button small" disabled={!valid || busy} onClick={() => changeStock("add")}>
            Add
          </button>
          <button
            type="button"
            className="button secondary small"
            disabled={!valid || busy}
            onClick={() => changeStock("reduce")}
          >
            Remove
          </button>
        </div>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </td>
    </tr>
  );
}
