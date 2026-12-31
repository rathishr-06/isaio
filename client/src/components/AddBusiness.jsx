import { useState } from "react";
import { createBusiness } from "../api";
import Icon from "./Icon";
import { ErrorNotice } from "./ui";

function moduleNames(modules, ready) {
  const chosen = modules.filter((module) => module.ready === ready);
  return chosen.map((module) => module.label).join(", ");
}

// Asks for the name of the new business. `type` was chosen on the page before.
export default function AddBusiness({ type, onAdded, onBack }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      onAdded(await createBusiness({ name, type: type.name }));
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <section className="panel add-business">
      <span className="type-icon">
        <Icon name={type.name} size={26} />
      </span>
      <h2>{type.title}</h2>
      <dl>
        <dt>Ready to use</dt>
        <dd>Dashboard, Action Center, Planner, AI Business Brain, {moduleNames(type.modules, true)}</dd>
        <dt>Planned, not available yet</dt>
        <dd>{moduleNames(type.modules, false)}</dd>
      </dl>
      <form className="stacked-form" onSubmit={handleSubmit}>
        <label>
          Business name
          <input required autoFocus maxLength={80} autoComplete="organization" value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        {error && <ErrorNotice message={error} />}
        <div className="form-actions">
          <button type="submit" className="button" disabled={saving}>
            {saving ? "Setting up…" : "Create business"}
          </button>
          <button type="button" className="button secondary" disabled={saving} onClick={onBack}>
            Back
          </button>
        </div>
      </form>
    </section>
  );
}
