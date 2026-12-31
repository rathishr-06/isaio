import { useEffect, useRef, useState } from "react";
import { deleteCustomer } from "../api";
import { ErrorNotice } from "./ui";

export default function DeleteCustomerDialog({ customer, onClose, onDeleted }) {
  const dialog = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  async function handleDelete() {
    setBusy(true);
    setError("");
    try {
      await deleteCustomer(customer._id);
      onDeleted();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="delete-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <h2 id="delete-title">Delete {customer.name}?</h2>
      <p>
        Their name, contact details and any login are removed, and past sales no longer show who bought. The sales and your totals stay as they
        are. This can't be undone.
      </p>
      {error && <ErrorNotice message={error} />}
      <div className="dialog-actions">
        <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
          Keep
        </button>
        <button type="button" className="button danger" disabled={busy} onClick={handleDelete}>
          {busy ? "Deleting…" : "Delete"}
        </button>
      </div>
    </dialog>
  );
}
