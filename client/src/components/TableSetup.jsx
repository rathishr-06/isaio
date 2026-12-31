import { useState } from "react";
import { addTables, removeTable } from "../api";
import ConfirmDialog from "./ConfirmDialog";
import { EmptyState, ErrorNotice } from "./ui";

export default function TableSetup({ tables, notify, onChanged }) {
  const first = tables.length === 0;
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(null);

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const names = first ? Array.from({ length: Number(value) }, (_, i) => `Table ${i + 1}`) : [value];
      await addTables(names);
      setValue("");
      notify(first ? "Tables added" : `${value.trim()} added`);
      await onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel">
      <header>
        <h2>Tables</h2>
        <p>Takeaway orders don&apos;t need a table.</p>
      </header>
      <form className="table-form" onSubmit={handleSubmit}>
        {first ? (
          <label key="count">
            How many tables do you have?
            <input required type="number" min="1" max="100" step="1" value={value} onChange={(event) => setValue(event.target.value)} />
          </label>
        ) : (
          <label key="name">
            New table name
            <input required maxLength={30} placeholder={`Table ${tables.length + 1}`} value={value} onChange={(event) => setValue(event.target.value)} />
          </label>
        )}
        <button type="submit" className="button" disabled={saving}>
          {saving ? "Saving…" : first ? "Add tables" : "Add table"}
        </button>
      </form>
      {error && <ErrorNotice message={error} />}
      {first ? (
        <EmptyState title="No tables yet">They are named Table 1, Table 2 and so on. You can add others by name later.</EmptyState>
      ) : (
        <ul className="table-list">
          {tables.map((table) => (
            <li key={table._id}>
              {table.name}
              <button type="button" className="link" aria-label={`Remove ${table.name}`} onClick={() => setRemoving(table)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {removing && (
        <ConfirmDialog
          title={`Remove ${removing.name}?`}
          confirm="Remove table"
          busyText="Removing…"
          keep="Keep table"
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await removeTable(removing._id);
            setRemoving(null);
            notify(`${removing.name} removed`);
            onChanged();
          }}
        >
          Its past orders and bills stay.
        </ConfirmDialog>
      )}
    </section>
  );
}
