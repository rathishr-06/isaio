import { useEffect, useRef, useState } from "react";
import { cancelSale } from "../api";
import { formatDateTime, formatMoney, formatNumber } from "../format";
import { ErrorNotice } from "./ui";

export default function CancelSaleDialog({ sale, onClose, onCancelled }) {
  const dialog = useRef(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const stocked = sale.items.filter((item) => item.type !== "service");

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      onCancelled(await cancelSale(sale._id, reason));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="cancel-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form onSubmit={handleSubmit}>
        <h2 id="cancel-title">Cancel this {formatMoney(sale.total)} sale?</h2>
        <p>
          Sold {formatDateTime(sale.soldAt)}. The sale is removed from your revenue
          {stocked.length > 0 && ", and these units go back into stock unless you've deleted the item"}. This can't be undone.
        </p>
        <ul>
          {stocked.map((item) => (
            <li key={item.product}>
              <span>{item.name}</span>
              <strong>+{formatNumber(item.quantity)}</strong>
            </li>
          ))}
        </ul>
        <label>
          Reason (optional)
          <input
            maxLength={200}
            placeholder="Wrong product"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        {error && <ErrorNotice message={error} />}
        <div className="dialog-actions">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
            Keep sale
          </button>
          <button type="submit" className="button danger" disabled={busy}>
            {busy ? "Cancelling…" : "Cancel sale"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
