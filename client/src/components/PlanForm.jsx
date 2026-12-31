import { useState } from "react";
import { savePlan } from "../api";
import { ErrorNotice } from "./ui";

// Adds a plan, changes one, or turns a service that is already sold into a plan.
export default function PlanForm({ plan, categories, onSaved, onCancel }) {
  const [form, setForm] = useState({
    name: plan?.name ?? "",
    category: plan?.category ?? "Membership",
    price: String(plan?.price ?? ""),
    count: String(plan?.duration?.count ?? 1),
    unit: plan?.duration?.unit ?? "month",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const field = (key) => ({ value: form[key], onChange: (event) => setForm({ ...form, [key]: event.target.value }) });

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      onSaved(
        await savePlan(plan?._id, {
          name: form.name,
          category: form.category,
          price: Number(form.price),
          duration: { count: Number(form.count), unit: form.unit },
        }),
      );
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      <h3 className="form-title">{plan ? (plan.duration ? `Edit ${plan.name}` : `Make ${plan.name} a plan`) : "New plan"}</h3>
      <label>
        Name
        <input autoFocus required maxLength={100} placeholder="3 months" {...field("name")} />
      </label>
      <label>
        Fee (₹)
        <input required type="number" min="0" step="0.01" {...field("price")} />
      </label>
      <label>
        Category
        <input required maxLength={60} list="plan-categories" {...field("category")} />
        <datalist id="plan-categories">
          {categories.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </label>
      <label>
        Lasts for
        <input required type="number" min="1" max={form.unit === "month" ? 60 : 1000} step="1" {...field("count")} />
      </label>
      <label>
        Counted in
        <select {...field("unit")}>
          <option value="month">Months</option>
          <option value="day">Days</option>
        </select>
      </label>
      <p className="form-note">
        Renewals in the same category follow one another. Use a different category for plans that run alongside, such as personal training.
        {plan?.duration && " Changes apply to new payments. Members keep the end date they have."}
      </p>
      <div className="form-actions">
        <button type="submit" className="button" disabled={saving}>
          {saving ? "Saving…" : "Save plan"}
        </button>
        <button type="button" className="button secondary" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
      </div>
      {error && <ErrorNotice message={error} />}
    </form>
  );
}
