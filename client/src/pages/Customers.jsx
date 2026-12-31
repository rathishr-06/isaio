import { useCallback, useEffect, useRef, useState } from "react";
import { addCustomer, getCustomers } from "../api";
import { formatDateTime, formatMoney, formatNumber } from "../format";
import { useMenu } from "../navigation";
import CustomerDetail from "../components/CustomerDetail";
import CustomerForm from "../components/CustomerForm";
import Icon from "../components/Icon";
import { EmptyState, ErrorNotice, LoadingBlock, StatCard } from "../components/ui";

export default function Customers({ user, notify }) {
  const menu = useMenu();
  const label = menu.label("Customers");
  const word = label.slice(0, -1).toLowerCase(); // customer, patient or member
  const [data, setData] = useState(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("spent");
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [error, setError] = useState("");
  const latest = useRef(0);

  const load = useCallback(() => {
    // Only the newest request may update the page.
    const request = ++latest.current;
    getCustomers(search.trim(), sort)
      .then((result) => {
        if (request !== latest.current) return;
        setData(result);
        setError("");
      })
      .catch((err) => request === latest.current && setError(err.message));
  }, [search, sort]);

  useEffect(() => {
    if (openId) return undefined;
    const timer = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [load, search, openId]);

  async function handleAdd(details) {
    const saved = await addCustomer(details);
    setAdding(false);
    notify(`${saved.name} added`);
    load();
  }

  if (openId) return <CustomerDetail id={openId} user={user} word={word} notify={notify} onBack={() => setOpenId(null)} />;
  if (!data) return error ? <ErrorNotice message={error} onRetry={load} /> : <LoadingBlock label="Loading the list" />;

  const { customers, found, count, recent, returning } = data;
  return (
    <>
      {error && <ErrorNotice message={error} onRetry={load} />}
      <section className="stats three" aria-label={label}>
        <StatCard label={label} value={formatNumber(count)} note="In your list" />
        <StatCard label="Bought in the last 30 days" value={formatNumber(recent)} note="Counts sales with a name" />
        <StatCard label="Came back" value={formatNumber(returning)} note="Bought more than once" />
      </section>

      <section className="panel">
        <div className="toolbar">
          <label className="search">
            <Icon name="search" size={18} />
            <input
              type="search"
              aria-label={`Search ${label.toLowerCase()}`}
              placeholder="Search name or phone number"
              maxLength={80}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <select aria-label="Sort by" value={sort} onChange={(event) => setSort(event.target.value)}>
            <option value="spent">Spent the most</option>
            <option value="recent">Bought most recently</option>
            <option value="name">Name</option>
          </select>
          {!adding && (
            <button type="button" className="button" onClick={() => setAdding(true)}>
              Add {word}
            </button>
          )}
        </div>

        {adding && (
          <CustomerForm
            word={word}
            onCancel={() => setAdding(false)}
            onSave={handleAdd}
          />
        )}

        {customers.length === 0 ? (
          <EmptyState title={count ? "No matches" : `No ${label.toLowerCase()} yet`}>
            {count ? "Try a different name or number." : `Add your first ${word} here, or while recording a sale.`}
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Phone</th>
                    <th className="num">Spent</th>
                    <th className="num">Purchases</th>
                    <th>Last purchase</th>
                    <th>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((person) => (
                    <tr key={person._id}>
                      <td className="primary">{person.name}</td>
                      <td className="nowrap">{person.phone || "–"}</td>
                      <td className="num strong">{formatMoney(person.spent)}</td>
                      <td className="num">{formatNumber(person.purchases)}</td>
                      <td className="nowrap">{person.lastAt ? formatDateTime(person.lastAt) : "–"}</td>
                      <td className="action">
                        <button type="button" className="link plain" aria-label={`Open ${person.name}`} onClick={() => setOpenId(person._id)}>
                          Open
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {found > customers.length && (
              <p className="footnote">
                Showing {formatNumber(customers.length)} of {formatNumber(found)}. Search to find the others.
              </p>
            )}
          </>
        )}
      </section>
    </>
  );
}
