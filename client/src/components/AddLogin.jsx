import { useState } from "react";
import { addLogin } from "../api";
import { ROLES } from "../access";
import { ErrorNotice } from "./ui";

const SOMEONE_ELSE = "other";

// Adds a staff or manager login, for an employee or for someone else.
export default function AddLogin({ employees, onAdded, onCancel }) {
  const [form, setForm] = useState({ person: "", name: "", login: "", role: "staff" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const isOther = form.person === SOMEONE_ELSE;

  // Each field's name is its key in the form.
  function handleChange(event) {
    setForm({ ...form, [event.target.name]: event.target.value });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const details = { login: form.login, role: form.role };
      if (isOther) details.name = form.name;
      else details.employeeId = form.person;
      onAdded(await addLogin(details));
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form className="stacked-form boxed" onSubmit={handleSubmit}>
      <label>
        Who is this login for?
        <select required name="person" value={form.person} onChange={handleChange}>
          <option value="">Choose a person</option>
          {employees.map((employee) => (
            <option key={employee._id} value={employee._id}>
              {employee.name}, {employee.role}
            </option>
          ))}
          <option value={SOMEONE_ELSE}>Someone not in Employees</option>
        </select>
      </label>
      {isOther && (
        <label>
          Their name
          <input required maxLength={80} name="name" value={form.name} onChange={handleChange} />
        </label>
      )}
      <label>
        Their email or mobile number
        <input required maxLength={120} autoComplete="off" name="login" value={form.login} onChange={handleChange} />
        <small>They sign in with this.</small>
      </label>
      <fieldset className="role-choice">
        <legend>What can they use?</legend>
        {["staff", "manager"].map((role) => (
          <label key={role}>
            <input type="radio" name="role" value={role} checked={form.role === role} onChange={handleChange} />
            <span>
              <strong>{ROLES[role].label}</strong>
              {ROLES[role].summary}
            </span>
          </label>
        ))}
      </fieldset>
      {error && <ErrorNotice message={error} />}
      <div className="form-actions">
        <button type="submit" className="button" disabled={saving}>
          {saving ? "Adding…" : "Add login"}
        </button>
        <button type="button" className="button secondary" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
