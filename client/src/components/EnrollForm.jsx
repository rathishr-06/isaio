import { useState } from "react";
import { enrollMember } from "../api";
import { formatMoney } from "../format";
import CustomerPicker from "./CustomerPicker";
import { ErrorNotice } from "./ui";

// Starts or renews a plan. `start` holds the member and plan when renewing.
export default function EnrollForm({ word, plans, staff, start, today, onSaved, onCancel }) {
  const [person, setPerson] = useState(start.person || null);
  const [form, setForm] = useState({
    planId: plans.some((plan) => plan._id === start.planId) ? start.planId : "",
    paid: "now",
    startsOn: "",
    employeeId: "",
  });
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const plan = plans.find((item) => item._id === form.planId);
  const earlier = form.paid === "earlier";

  // Changed details are a different payment, so they get a new ID.
  function change(next) {
    setForm({ ...form, ...next });
    setRequestId(crypto.randomUUID());
    setError("");
  }
  const field = (key) => ({ value: form[key], onChange: (event) => change({ [key]: event.target.value }) });

  async function handleSubmit(event) {
    event.preventDefault();
    if (!person) {
      setError(`Choose a ${word} first.`);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const saved = await enrollMember({
        requestId,
        customerId: person._id,
        planId: form.planId,
        startsOn: form.startsOn,
        ...(earlier ? { alreadyPaid: true } : { employeeId: form.employeeId || null }),
      });
      onSaved(person, saved);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <div className="enroll">
      <h3 className="form-title">{start.person ? `Renew for ${start.person.name}` : `Give a ${word} a plan`}</h3>
      {!start.person && (
        <CustomerPicker
          required
          word={word}
          value={person}
          disabled={saving}
          onChange={(next) => {
            setPerson(next);
            change({});
          }}
        />
      )}
      <form className="form" onSubmit={handleSubmit}>
        <label>
          Plan
          <select required {...field("planId")}>
            <option value="">Choose a plan</option>
            {plans.map((item) => (
              <option key={item._id} value={item._id}>
                {item.name}, {formatMoney(item.price)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {earlier ? "Started on" : "Starts on (optional)"}
          <input type="date" required={earlier} max={earlier ? today : undefined} {...field("startsOn")} />
        </label>
        {!earlier && staff.length > 0 && (
          <label>
            Sold by
            <select {...field("employeeId")}>
              <option value="">No staff name</option>
              {staff.map((one) => (
                <option key={one._id} value={one._id}>
                  {one.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <fieldset className="type-choice">
          <legend>Payment</legend>
          <label>
            <input type="radio" name="paid" checked={!earlier} onChange={() => change({ paid: "now", startsOn: "" })} />
            Collected now
          </label>
          <label>
            <input type="radio" name="paid" checked={earlier} onChange={() => change({ paid: "earlier", startsOn: "" })} />
            Paid before using this app
          </label>
        </fieldset>
        <p className="form-note">
          {earlier
            ? "Only the dates are saved. No payment is added to your revenue."
            : "Without a start date, the plan starts today, or the day after their present plan ends."}
        </p>
        <div className="form-actions">
          <button type="submit" className="button" disabled={saving}>
            {saving ? "Saving…" : earlier ? "Save dates" : plan ? `Record ${formatMoney(plan.price)}` : "Record payment"}
          </button>
          <button type="button" className="button secondary" disabled={saving} onClick={onCancel}>
            Cancel
          </button>
        </div>
        {error && <ErrorNotice message={error} />}
      </form>
    </div>
  );
}
