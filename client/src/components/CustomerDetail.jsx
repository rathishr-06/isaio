import { useCallback, useEffect, useState } from "react";
import { getCustomer, updateCustomer } from "../api";
import { isOwner } from "../access";
import { formatDateTime, formatMoney, formatNumber } from "../format";
import CustomerForm from "./CustomerForm";
import CustomerLogin from "./CustomerLogin";
import DeleteCustomerDialog from "./DeleteCustomerDialog";
import PurchaseHistory from "./PurchaseHistory";
import { ErrorNotice, LoadingBlock, StatCard } from "./ui";

// One customer: contact details, purchases and login. `word` is customer, patient or member.
export default function CustomerDetail({ id, user, word, notify, onBack }) {
  const [data, setData] = useState(null);
  const [mode, setMode] = useState(""); // "", "edit" or "delete"
  const [error, setError] = useState("");

  const load = useCallback(() => {
    getCustomer(id)
      .then((result) => {
        setData(result);
        setError("");
      })
      .catch((err) => setError(err.message));
  }, [id]);

  useEffect(load, [load]);

  async function handleSave(details) {
    await updateCustomer(id, details);
    setMode("");
    notify("Details saved");
    load();
  }

  function handleDeleted() {
    notify(`${data.customer.name} deleted`);
    onBack();
  }

  const back = (
    <button type="button" className="link plain back" onClick={onBack}>
      Back to the list
    </button>
  );
  if (!data) {
    return (
      <>
        {back}
        {error ? <ErrorNotice message={error} onRetry={load} /> : <LoadingBlock label="Loading purchases" />}
      </>
    );
  }

  const { customer, spent, purchases, lastAt, average, sales } = data;
  const contact = [customer.phone, customer.email].filter(Boolean).join(", ");
  return (
    <>
      {back}
      {error && <ErrorNotice message={error} onRetry={load} />}
      <section className="panel">
        <header className="with-action wrap">
          <div>
            <h2>{customer.name}</h2>
            <p>{contact || "No contact details"}</p>
          </div>
          {mode !== "edit" && (
            <div className="action-buttons">
              <button type="button" className="button secondary small" onClick={() => setMode("edit")}>
                Edit
              </button>
              <button type="button" className="button secondary small" onClick={() => setMode("delete")}>
                Delete
              </button>
            </div>
          )}
        </header>
        {mode === "edit" && (
          <CustomerForm
            word={word}
            customer={customer}
            onCancel={() => setMode("")}
            onSave={handleSave}
          />
        )}
      </section>

      <section className="stats three spaced-row" aria-label="Purchases">
        <StatCard label="Spent in total" value={formatMoney(spent)} note={purchases === 1 ? "1 purchase" : `${formatNumber(purchases)} purchases`} />
        <StatCard label="Average purchase" value={purchases ? formatMoney(average) : "–"} note="Cancelled sales don't count" />
        <StatCard label="Last purchase" value={lastAt ? formatDateTime(lastAt) : "–"} note={lastAt ? "Completed sale" : "Nothing bought yet"} />
      </section>

      <PurchaseHistory sales={sales} word={word} />

      {isOwner(user) && <CustomerLogin customer={customer} word={word} notify={notify} />}

      {mode === "delete" && (
        <DeleteCustomerDialog
          customer={customer}
          onClose={() => setMode("")}
          onDeleted={handleDeleted}
        />
      )}
    </>
  );
}
