import { useEffect, useRef, useState } from "react";
import { ErrorNotice } from "./ui";

// Adds or changes someone's contact details. `short` leaves out the email, for use while billing.
export default function CustomerForm({ word, customer, startName = "", short, onSave, onCancel }) {
  const [form, setForm] = useState({
    name: customer?.name || startName,
    phone: customer?.phone || "",
    email: customer?.email || "",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const firstField = useRef(null);

  useEffect(() => firstField.current?.focus(), []);

  // Each field's name is its key in the form.
  function handleChange(event) {
    setForm({ ...form, [event.target.name]: event.target.value });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSave(form);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form className={short ? "stacked-form boxed" : "form"} onSubmit={handleSubmit}>
      <label>
        Name
        <input ref={firstField} required maxLength={80} autoComplete="off" name="name" value={form.name} onChange={handleChange} />
      </label>
      <label>
        Phone (optional)
        <input type="tel" maxLength={20} autoComplete="off" name="phone" value={form.phone} onChange={handleChange} />
      </label>
      {!short && (
        <label>
          Email (optional)
          <input type="email" maxLength={120} autoComplete="off" name="email" value={form.email} onChange={handleChange} />
        </label>
      )}
      <div className="form-actions">
        <button type="submit" className="button" disabled={saving}>
          {saving ? "Saving…" : customer ? "Save changes" : `Add ${word}`}
        </button>
        <button type="button" className="button secondary" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
      </div>
      {error && <ErrorNotice message={error} />}
    </form>
  );
}
