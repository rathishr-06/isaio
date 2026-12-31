import { useState } from "react";
import { setProductCost } from "../api";
import { formatMoney } from "../format";

// Shows what one unit costs the business. Clicking it opens a small form to change it.
export default function CostCell({ product, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const known = typeof product.costPrice === "number";

  function startEditing() {
    setValue(known ? String(product.costPrice) : "");
    setEditing(true);
  }

  function handleKeyDown(event) {
    if (event.key === "Escape") setEditing(false);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const updated = await setProductCost(product._id, Number(value));
      onSaved(updated);
      setEditing(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!editing) {
    return (
      <button
        type="button"
        className="link plain cost"
        aria-label={`${known ? "Change" : "Set"} the cost of ${product.name}`}
        onClick={startEditing}
      >
        {known ? formatMoney(product.costPrice) : "Set cost"}
      </button>
    );
  }

  return (
    <form className="cost-edit" onSubmit={handleSubmit} onKeyDown={handleKeyDown}>
      <input
        autoFocus
        required
        type="number"
        min="0"
        step="0.01"
        aria-label={`Cost of ${product.name}`}
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <button type="submit" className="button small" disabled={busy}>
        Save
      </button>
      {error && <p className="field-error">{error}</p>}
    </form>
  );
}
