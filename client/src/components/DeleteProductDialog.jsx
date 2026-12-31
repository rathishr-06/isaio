import { useEffect, useRef, useState } from "react";
import { deleteProduct } from "../api";
import { formatNumber } from "../format";
import { ErrorNotice } from "./ui";

export default function DeleteProductDialog({ product, onClose, onDeleted }) {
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
      await deleteProduct(product._id);
      onDeleted(product);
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
      <h2 id="delete-title">Delete “{product.name}”?</h2>
      <p>
        {product.quantity > 0 && `Its ${formatNumber(product.quantity)} units leave your stock. `}
        Past sales and profit stay as they are. This can't be undone.
      </p>
      {error && <ErrorNotice message={error} />}
      <div className="dialog-actions">
        <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
          Keep item
        </button>
        <button type="button" className="button danger" disabled={busy} onClick={handleDelete}>
          {busy ? "Deleting…" : "Delete item"}
        </button>
      </div>
    </dialog>
  );
}
