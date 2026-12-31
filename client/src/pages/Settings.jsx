import { useEffect, useState } from "react";
import { getBusiness, saveBusiness, setModule } from "../api";
import { isOwner } from "../access";
import ChangePassword from "../components/ChangePassword";
import TeamLogins from "../components/TeamLogins";
import { ErrorNotice, LoadingBlock } from "../components/ui";

function BusinessDetails({ onSaved, notify }) {
  const [types, setTypes] = useState(null);
  const [options, setOptions] = useState([]);
  const [form, setForm] = useState({ name: "", type: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getBusiness()
      .then((data) => {
        setTypes(data.types);
        setOptions(data.options);
        setForm({ name: data.business.name, type: data.business.type });
      })
      .catch((err) => setError(err.message));
  }, []);

  async function save(action, message) {
    setSaving(true);
    setError("");
    try {
      const data = await action();
      setOptions(data.options);
      onSaved(data.business);
      notify(message);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (!types) return error ? <ErrorNotice message={error} /> : <LoadingBlock label="Loading your details" />;

  return (
    <>
    <section className="panel settings">
      <header>
        <h2>Your business</h2>
        <p>The type decides which modules you see and what they are called. Changing it never deletes records.</p>
      </header>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save(() => saveBusiness(form), "Business details saved");
        }}
      >
        <label>
          Business name
          <input
            required
            maxLength={80}
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />
        </label>
        <label>
          Business type
          <select required value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>
            <option value="">Choose a type</option>
            {types.map((type) => (
              <option key={type.name} value={type.name}>
                {type.title}
              </option>
            ))}
          </select>
        </label>
        {error && <ErrorNotice message={error} />}
        <button type="submit" className="button" disabled={saving}>
          {saving ? "Saving…" : "Save details"}
        </button>
      </form>
    </section>
    <section className="panel settings">
      <header>
        <h2>Modules</h2>
        <p>Switch off what you don't use. The records stay, and come back when you switch it on.</p>
      </header>
      <ul className="module-list">
        {options.map((option) => (
          <li key={option.id}>
            <label>
              <input
                type="checkbox"
                checked={option.on}
                disabled={saving}
                onChange={() => save(() => setModule(option.id, !option.on), `${option.label} switched ${option.on ? "off" : "on"}`)}
              />
              {option.label}
              {["memberships", "appointments"].includes(option.id) && <small>Needs the customer list</small>}
            </label>
          </li>
        ))}
      </ul>
    </section>
    </>
  );
}

export default function Settings({ user, onSaved, notify }) {
  return (
    <div className="settings-page">
      {isOwner(user) && <BusinessDetails onSaved={onSaved} notify={notify} />}
      {isOwner(user) && <TeamLogins notify={notify} />}
      <section className="panel settings">
        <header>
          <h2>Your password</h2>
          <p>Changing it signs you out on your other devices.</p>
        </header>
        <ChangePassword onChanged={() => notify("Password changed")} />
      </section>
    </div>
  );
}
