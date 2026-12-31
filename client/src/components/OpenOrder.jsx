import { useRef, useState } from "react";
import { billTableOrder, cancelTableOrder, changeOrderItem, moveTableOrder } from "../api";
import { formatDateTime, formatMoney, formatNumber } from "../format";
import { useMenu } from "../navigation";
import ConfirmDialog from "./ConfirmDialog";
import CustomerPicker from "./CustomerPicker";
import Icon from "./Icon";
import { EmptyState, ErrorNotice } from "./ui";

// One table's order: the menu on one side, what they are having and the bill on the other.
export default function OpenOrder({ order, menu, tables, busyTables, staff, staffView, onChanged, onClosed, onBack }) {
  const { customerWord } = useMenu();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [customer, setCustomer] = useState(null);
  const [employeeId, setEmployeeId] = useState("");
  const [saving, setSaving] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState("");
  const current = useRef(null);

  const categories = [...new Set(menu.map((item) => item.category))];
  const query = search.trim().toLowerCase();
  const shown = menu.filter((item) => (!category || item.category === category) && item.name.toLowerCase().includes(query));
  const leftOf = new Map(menu.map((item) => [item._id, item.left]));

  // The list is loaded again after a failure too, because someone else may have changed the order.
  async function run(action) {
    setSaving(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err.message);
    }
    await onChanged();
    setSaving(false);
  }
  const change = (productId, units) => run(() => changeOrderItem(order._id, productId, units));

  async function bill() {
    setSaving(true);
    setError("");
    try {
      const saved = await billTableOrder(order._id, { total: order.total, customerId: customer?._id ?? null, employeeId: employeeId || null });
      onClosed(`${saved.place}: ${formatMoney(saved.total)} bill saved`);
    } catch (err) {
      setError(err.message);
      await onChanged();
      setSaving(false);
    }
  }

  return (
    <>
      <button type="button" className="link plain back" onClick={onBack}>
        Back to all orders
      </button>
      <div className="order-page">
        <section className="panel">
          <header>
            <h2>Menu</h2>
          </header>
          <div className="toolbar">
            <label className="search">
              <Icon name="search" size={18} />
              <input type="search" aria-label="Search the menu" placeholder="Search the menu" value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
            <select aria-label="Menu section" value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="">All sections</option>
              {categories.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </div>
          {shown.length === 0 ? (
            <EmptyState title={menu.length ? "No matches" : "The menu is empty"}>{menu.length ? "Try a different search or section." : "Add dishes and drinks first, then take orders here."}</EmptyState>
          ) : (
            <ul className="menu-items">
              {shown.map((item) => (
                <li key={item._id}>
                  <button type="button" disabled={saving || item.left === 0} aria-label={`Add ${item.name}`} onClick={() => change(item._id, 1)}>
                    <strong>{item.name}</strong>
                    <span>
                      {formatMoney(item.price)}
                      {item.left !== null && <small>{item.left === 0 ? "Sold out" : `${formatNumber(item.left)} left`}</small>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {order.units > 0 && (
            <button type="button" className="button order-jump" onClick={() => current.current?.scrollIntoView({ behavior: "smooth" })}>
              See order, {formatNumber(order.units)} {order.units === 1 ? "item" : "items"}, {formatMoney(order.total)}
            </button>
          )}
        </section>

        <section className="panel current-order" ref={current}>
          <header>
            <h2>{order.place}</h2>
            <p>
              Opened {formatDateTime(order.openedAt)}
              {order.openedBy && ` by ${order.openedBy}`}
            </p>
          </header>
          {error && <ErrorNotice message={error} />}
          {order.items.length === 0 ? (
            <EmptyState title="Nothing ordered yet">Choose items from the menu.</EmptyState>
          ) : (
            <>
              <ul className="order-items">
                {order.items.map((item) => (
                  <li key={item.productId}>
                    <div>
                      <strong>{item.name}</strong>
                      <span>{item.price === null ? "No longer on the menu. Take it off to bill" : `${formatMoney(item.price)} each`}</span>
                    </div>
                    <div className="stepper">
                      <button type="button" aria-label={`One less ${item.name}`} disabled={saving} onClick={() => change(item.productId, -1)}>
                        −
                      </button>
                      <b>{formatNumber(item.quantity)}</b>
                      <button type="button" aria-label={`One more ${item.name}`} disabled={saving || item.price === null || leftOf.get(item.productId) === 0} onClick={() => change(item.productId, 1)}>
                        +
                      </button>
                    </div>
                    <b className="amount">{item.price === null ? "–" : formatMoney(item.subtotal)}</b>
                  </li>
                ))}
              </ul>
              <div className="sale-total">
                <span>Total</span>
                <strong>{formatMoney(order.total)}</strong>
              </div>
              {customerWord && <CustomerPicker word={customerWord} value={customer} disabled={saving} onChange={setCustomer} />}
              {staff.length > 0 && (
                <label className="sold-by">
                  Served by
                  <select value={employeeId} disabled={saving} onChange={(event) => setEmployeeId(event.target.value)}>
                    <option value="">No staff name</option>
                    {staff.map((person) => (
                      <option key={person._id} value={person._id}>
                        {person.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button type="button" className="button wide" disabled={saving || order.items.some((item) => item.price === null)} onClick={bill}>
                {saving ? "Saving…" : `Bill ${formatMoney(order.total)}`}
              </button>
            </>
          )}
          <div className="order-tools">
            <label>
              Move to
              <select value={order.tableId || ""} disabled={saving} onChange={(event) => run(() => moveTableOrder(order._id, event.target.value || null))}>
                <option value="">Takeaway</option>
                {tables.map((table) => (
                  <option key={table._id} value={table._id} disabled={busyTables.has(table._id) && table._id !== order.tableId}>
                    {table.name}
                    {busyTables.has(table._id) && table._id !== order.tableId ? " (busy)" : ""}
                  </option>
                ))}
              </select>
            </label>
            {(!staffView || order.items.length === 0) && (
              <button type="button" className="link" disabled={saving} onClick={() => setCancelling(true)}>
                Cancel order
              </button>
            )}
          </div>
        </section>
      </div>
      {cancelling && (
        <ConfirmDialog
          title={`Cancel the order for ${order.place}?`}
          confirm="Cancel order"
          busyText="Cancelling…"
          keep="Keep order"
          onClose={() => setCancelling(false)}
          onConfirm={async () => {
            const { place } = await cancelTableOrder(order._id);
            onClosed(`${place}: order cancelled`);
          }}
        >
          {order.items.length === 0 ? "Nothing was ordered." : `${formatMoney(order.total)} won't be billed, and stock stays as it is.`}
        </ConfirmDialog>
      )}
    </>
  );
}
