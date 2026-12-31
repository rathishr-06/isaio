import { useEffect, useRef, useState } from "react";
import { approveAction, cancelOrder, receiveOrder, rejectAction, resolveAction } from "../api";
import { formatMoney, formatNumber } from "../format";
import { ErrorNotice } from "./ui";

const asNumber = (value) => Number(value);

// What each decision says, asks for and sends
function stepFor(step, item) {
  const { action } = item;
  if (step === "reject") {
    return { title: "Turn this down?", text: `“${item.title}” leaves the list for now. It comes back later if it is still a problem.`, note: "Reason (optional)", button: "Reject", send: (value, note) => rejectAction(item.key, note) };
  }
  if (step === "resolve") {
    return { title: "Already handled?", text: `“${item.title}” leaves the list. It comes back later if your figures still show the problem.`, note: "What did you do? (optional)", button: "Mark as done", send: (value, note) => resolveAction(item.key, note) };
  }
  if (step === "cancel") {
    return { title: `Cancel the order for ${action.name}?`, text: "Nothing is added to your stock. Tell the supplier yourself.", note: "Reason (optional)", button: "Cancel order", back: "Keep order", danger: true, send: (value, note) => cancelOrder(item.id, note) };
  }
  if (step === "receive") {
    return { title: `${action.name} arrived?`, text: `You ordered ${formatNumber(action.value)}. Enter how many came, and they are added to your stock.`, input: { label: "Units that came", start: action.value, step: "1", min: "1" }, button: "Add to stock", send: (value) => receiveOrder(item.id, asNumber(value)) };
  }
  if (action.kind === "setPrice") {
    return { title: `Change the price of ${action.name}?`, text: `It sells for ${formatMoney(action.from)} now. Customers pay the new price from the next sale. Packed goods can't be sold above MRP.`, input: { label: "New price (₹)", start: action.suggested, step: "0.01", min: "0.01" }, button: "Approve new price", send: (value) => approveAction(item.key, asNumber(value), action.from) };
  }
  if (action.kind === "addStock") {
    return { title: `Order ${action.name}?`, text: "Call the supplier to place the order. Your stock goes up only after you say it arrived.", input: { label: "Units to order", start: action.suggested, step: "1", min: "1" }, button: "Approve order", send: (value) => approveAction(item.key, asNumber(value)) };
  }
  return { title: `Delete the second entry of ${action.name}?`, text: `Do this only if it was typed twice. If you really paid ${formatMoney(action.from)} twice, ask for the money back and mark this as done.`, button: "Approve and delete entry", danger: true, send: () => approveAction(item.key) };
}

export default function DecisionDialog({ step, item, onClose, onDecided }) {
  const dialog = useRef(null);
  const content = stepFor(step, item);
  const [value, setValue] = useState(String(content.input?.start ?? ""));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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
      onDecided(await content.send(value, note));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="decision-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form onSubmit={handleSubmit}>
        <h2 id="decision-title">{content.title}</h2>
        <p>{content.text}</p>
        {content.input && (
          <label className="dialog-field">
            {content.input.label}
            <input required autoFocus type="number" min={content.input.min} step={content.input.step} value={value} onChange={(event) => setValue(event.target.value)} />
          </label>
        )}
        {content.note && (
          <label className="dialog-field">
            {content.note}
            <input maxLength={200} value={note} onChange={(event) => setNote(event.target.value)} />
          </label>
        )}
        {error && <ErrorNotice message={error} />}
        <div className="dialog-actions">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
            {content.back || "Go back"}
          </button>
          <button type="submit" className={`button ${content.danger ? "danger" : ""}`} disabled={busy}>
            {busy ? "Saving…" : content.button}
          </button>
        </div>
      </form>
    </dialog>
  );
}
