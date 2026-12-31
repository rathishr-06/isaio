import { useEffect, useRef, useState } from "react";
import { ErrorNotice } from "./ui";

export default function ConfirmDialog({ title, children, confirm, busyText, keep, onConfirm, onClose }) {
  const dialog = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  async function handleConfirm() {
    setBusy(true);
    setError("");
    try {
      await onConfirm();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="confirm-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <h2 id="confirm-title">{title}</h2>
      <p>{children}</p>
      {error && <ErrorNotice message={error} />}
      <div className="dialog-actions">
        <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
          {keep}
        </button>
        <button type="button" className="button danger" disabled={busy} onClick={handleConfirm}>
          {busy ? busyText : confirm}
        </button>
      </div>
    </dialog>
  );
}
