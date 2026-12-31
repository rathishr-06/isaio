import { useEffect, useState } from "react";
import { addCustomer, pickCustomers } from "../api";
import CustomerForm from "./CustomerForm";

// Chooses who a sale is for, by name or phone number. Leaving it empty is fine unless `required`.
export default function CustomerPicker({ word, required, value, disabled, onChange }) {
  const [search, setSearch] = useState("");
  const [result, setResult] = useState({ search: "", people: [] });
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const text = search.trim();

  useEffect(() => {
    if (text.length < 2) return undefined;
    let current = true; // a slow reply to older text is ignored
    const timer = setTimeout(() => {
      pickCustomers(text)
        .then((people) => {
          if (!current) return;
          setResult({ search: text, people });
          setError("");
        })
        .catch((err) => current && setError(err.message));
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [text]);

  function choose(person) {
    setSearch("");
    setAdding(false);
    onChange(person);
  }

  if (value) {
    return (
      <div className="picked">
        <span>
          For <strong>{value.name}</strong> {value.phone}
        </span>
        <button type="button" className="link" disabled={disabled} aria-label={`Remove ${value.name}`} onClick={() => onChange(null)}>
          Remove
        </button>
      </div>
    );
  }
  if (adding) {
    return (
      <CustomerForm
        short
        word={word}
        startName={/\d/.test(text) ? "" : text}
        onCancel={() => setAdding(false)}
        onSave={async (details) => choose(await addCustomer(details))}
      />
    );
  }

  const searched = text.length >= 2 && result.search === text;
  return (
    <div className="picker">
      <label>
        {word[0].toUpperCase() + word.slice(1)}{required ? "" : " (optional)"}
        <input
          type="search"
          autoComplete="off"
          placeholder="Name or phone number"
          value={search}
          disabled={disabled}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      {error && <p className="hint" role="alert">{error}</p>}
      {searched && (
        <ul>
          {result.people.map((person) => (
            <li key={person._id}>
              <button type="button" onClick={() => choose(person)}>
                <strong>{person.name}</strong> {person.phone}
              </button>
            </li>
          ))}
          <li>
            <button type="button" onClick={() => setAdding(true)}>
              {result.people.length === 0 ? "No match. " : ""}Add a new {word}
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
