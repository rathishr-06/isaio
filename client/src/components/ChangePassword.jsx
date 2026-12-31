import { useState } from "react";
import { changePassword } from "../api";
import PasswordField from "./PasswordField";
import { ErrorNotice } from "./ui";

export default function ChangePassword({ currentLabel = "Current password", onChanged }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const session = await changePassword(current, next);
      setCurrent("");
      setNext("");
      onChanged(session);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="stacked-form" onSubmit={handleSubmit}>
      <PasswordField label={currentLabel} value={current} onChange={setCurrent} />
      <PasswordField label="New password" hint="8 characters or more" isNew value={next} onChange={setNext} />
      {error && <ErrorNotice message={error} />}
      <button type="submit" className="button" disabled={saving}>
        {saving ? "Saving…" : "Save password"}
      </button>
    </form>
  );
}
