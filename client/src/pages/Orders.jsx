import { useCallback, useEffect, useState } from "react";
import { isStaff } from "../access";
import { getTableOrders, openTableOrder } from "../api";
import OpenOrder from "../components/OpenOrder";
import PastOrders from "../components/PastOrders";
import TableSetup from "../components/TableSetup";
import { EmptyState, ErrorNotice, LoadingBlock, StatCard } from "../components/ui";
import { formatClockTime, formatMoney, formatNumber } from "../format";

const REFRESH_MS = 15_000;

function Place({ name, order, disabled, onClick }) {
  return (
    <li>
      <button type="button" className={order ? "busy" : ""} disabled={disabled} aria-label={order ? `Open the order for ${name}` : `Start an order for ${name}`} onClick={onClick}>
        <strong>{name}</strong>
        {order ? (
          <>
            <b>{formatMoney(order.total)}</b>
            <span>
              {formatNumber(order.units)} {order.units === 1 ? "item" : "items"}, since {formatClockTime(order.openedAt)}
            </span>
          </>
        ) : (
          <span>Free</span>
        )}
      </button>
    </li>
  );
}

export default function Orders({ user, notify }) {
  const staffView = isStaff(user);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("open");
  const [openId, setOpenId] = useState("");
  const [starting, setStarting] = useState(false);

  const load = useCallback(
    () =>
      getTableOrders()
        .then((result) => {
          setData(result);
          setError("");
        })
        .catch((err) => setError(err.message)),
    [],
  );

  // Several people take orders at once, so the page keeps itself up to date.
  useEffect(() => {
    load();
    const timer = setInterval(() => document.visibilityState === "visible" && load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  if (!data) return error ? <ErrorNotice message={error} onRetry={load} /> : <LoadingBlock label="Loading orders" />;

  const { tables, orders, menu, staff, closed } = data;
  const byTable = new Map(orders.filter((order) => order.tableId).map((order) => [order.tableId, order]));
  const takeaway = orders.filter((order) => !order.tableId);
  const current = orders.find((order) => order._id === openId);

  async function start(tableId) {
    setStarting(true);
    try {
      const order = await openTableOrder({ requestId: crypto.randomUUID(), tableId });
      await load();
      setOpenId(order._id);
      window.scrollTo(0, 0);
    } catch (err) {
      await load();
      setError(err.message);
    } finally {
      setStarting(false);
    }
  }

  if (current) {
    return (
      <OpenOrder
        key={current._id}
        order={current}
        menu={menu}
        tables={tables}
        busyTables={new Set(byTable.keys())}
        staff={staff}
        staffView={staffView}
        onChanged={load}
        onBack={() => setOpenId("")}
        onClosed={(message) => {
          setOpenId("");
          notify(message);
          load();
        }}
      />
    );
  }

  return (
    <>
      {error && <ErrorNotice message={error} onRetry={load} />}
      {openId && (
        <div className="notice">
          <span>That order was closed by someone else.</span>
          <button type="button" className="button secondary small" onClick={() => setOpenId("")}>
            OK
          </button>
        </div>
      )}
      <section className="stats three" aria-label="Orders">
        <StatCard label="Busy tables" value={formatNumber(byTable.size)} note={tables.length ? `Out of ${formatNumber(tables.length)}` : "No tables set up"} />
        <StatCard label="Takeaway orders" value={formatNumber(takeaway.length)} note="Open now" />
        <StatCard label="Not billed yet" value={formatMoney(Math.round(orders.reduce((sum, order) => sum + order.total, 0) * 100) / 100)} note="Across all open orders" />
      </section>

      {!staffView && (
        <div className="tab-row">
          <div className="segmented" role="group" aria-label="Show">
            {[
              ["open", "Open orders"],
              ["past", "Past orders"],
              ["tables", "Tables"],
            ].map(([key, label]) => (
              <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === "past" ? (
        <PastOrders orders={closed} />
      ) : tab === "tables" ? (
        <TableSetup key={tables.length === 0 ? "first" : "more"} tables={tables} notify={notify} onChanged={load} />
      ) : (
        <>
          <section className={`panel ${staffView ? "spaced-row" : ""}`}>
            <header>
              <h2>Tables</h2>
              {tables.length > 0 && <p>Choose a table to start or continue its order.</p>}
            </header>
            {tables.length === 0 ? (
              <EmptyState
                title="No tables set up"
                action={
                  !staffView && (
                    <button type="button" className="button" onClick={() => setTab("tables")}>
                      Set up tables
                    </button>
                  )
                }
              >
                {staffView ? "Ask your manager to add them. You can take takeaway orders now." : "Add them once, or use takeaway orders only."}
              </EmptyState>
            ) : (
              <ul className="places">
                {tables.map((table) => {
                  const order = byTable.get(table._id);
                  return <Place key={table._id} name={table.name} order={order} disabled={starting} onClick={() => (order ? setOpenId(order._id) : start(table._id))} />;
                })}
              </ul>
            )}
          </section>
          <section className="panel spaced-row">
            <header className="with-action wrap">
              <h2>Takeaway</h2>
              <button type="button" className="button" disabled={starting} onClick={() => start(null)}>
                New takeaway
              </button>
            </header>
            {takeaway.length === 0 ? (
              <EmptyState title="No takeaway orders open">Start one for a parcel order.</EmptyState>
            ) : (
              <ul className="places">
                {takeaway.map((order) => (
                  <Place key={order._id} name={order.place} order={order} disabled={starting} onClick={() => setOpenId(order._id)} />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  );
}
