import { useCallback, useEffect, useState } from "react";
import { addSupplier, cancelPurchase, deleteSupplier, getOrders, getProducts, getSuppliers, updateSupplier } from "../api";
import ConfirmDialog from "../components/ConfirmDialog";
import CustomerForm from "../components/CustomerForm";
import NewOrder from "../components/NewOrder";
import ReceiveOrder from "../components/ReceiveOrder";
import { EmptyState, ErrorNotice, LoadingBlock, StatCard } from "../components/ui";
import { formatDateTime, formatDay, formatMoney, formatNumber } from "../format";

const orderName = (order) => `PO-${order.number}`;
const itemList = (items, units) => items.map((item) => `${item.name} × ${formatNumber(item[units])}`).join(", ");
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

function WaitingOrder({ order, products, receiving, onReceive, onReceived, onClose, onCancel, notify }) {
  async function copy() {
    // Names and units only, so it can go to the supplier without showing your costs.
    const text = [`Order ${orderName(order)}`, ...order.items.map((item) => `${item.name}: ${item.ordered}`)].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      notify(`${orderName(order)} copied`);
    } catch {
      notify("Couldn't copy. Select the order and copy it instead");
    }
  }

  return (
    <li>
      <div className="order-head">
        <div>
          <strong>
            {orderName(order)}, {order.supplierName}
          </strong>{" "}
          {order.late && <span className="badge out">Late</span>}
          <p>{itemList(order.items, "ordered")}</p>
          <p className="sub">
            Ordered {formatDateTime(order.createdAt)}
            {order.expectedOn && `, expected ${formatDay(order.expectedOn)}`}
          </p>
        </div>
        <b>{order.total === null ? "Cost not known" : formatMoney(order.total)}</b>
      </div>
      {receiving ? (
        <ReceiveOrder order={order} products={products} onReceived={onReceived} onCancel={onClose} />
      ) : (
        <div className="action-buttons">
          <button type="button" className="button small" aria-label={`Receive ${orderName(order)}`} onClick={onReceive}>
            Receive
          </button>
          <button type="button" className="button secondary small" aria-label={`Copy ${orderName(order)}`} onClick={copy}>
            Copy order
          </button>
          <button type="button" className="link" aria-label={`Cancel ${orderName(order)}`} onClick={onCancel}>
            Cancel order
          </button>
        </div>
      )}
    </li>
  );
}

// `suggested` holds products and units sent from the planner's order list.
export default function Suppliers({ suggested, notify }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("orders");
  const [ordering, setOrdering] = useState(suggested.length > 0);
  const [start, setStart] = useState(suggested);
  const [receivingId, setReceivingId] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [editing, setEditing] = useState(null); // null: closed, {}: new supplier, otherwise the one being changed
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(() => {
    Promise.all([getSuppliers(), getOrders(), getProducts()])
      .then(([suppliers, orders, products]) => {
        setData({
          suppliers,
          ...orders,
          products: products.filter((product) => product.type !== "service").sort((a, b) => a.name.localeCompare(b.name)),
        });
        setError("");
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(load, [load]);

  if (!data) return error ? <ErrorNotice message={error} onRetry={load} /> : <LoadingBlock label="Loading orders" />;

  const { suppliers, waiting, closed, products } = data;
  const late = waiting.filter((order) => order.late).length;
  const value = Math.round(waiting.reduce((sum, order) => sum + (order.total || 0), 0) * 100) / 100;
  const unpriced = waiting.some((order) => order.total === null);

  const supplierForm = editing && (
    <CustomerForm
      key={editing._id || "new"}
      word="supplier"
      customer={editing._id ? editing : null}
      onCancel={() => setEditing(null)}
      onSave={async (details) => {
        const saved = editing._id ? await updateSupplier(editing._id, details) : await addSupplier(details);
        setEditing(null);
        notify(editing._id ? "Details saved" : `${saved.name} added`);
        load();
      }}
    />
  );

  return (
    <>
      {error && <ErrorNotice message={error} onRetry={load} />}
      <section className="stats three" aria-label="Orders">
        <StatCard
          label="Orders on the way"
          value={formatNumber(waiting.length)}
          note={waiting.length === 0 ? "Nothing to receive" : `${formatMoney(value)}${unpriced ? ", some costs not known" : ""}`}
        />
        <StatCard label="Late" value={formatNumber(late)} note="Past the expected date" tone={late > 0 ? "bad" : undefined} />
        <StatCard label="Suppliers" value={formatNumber(suppliers.length)} note="In your list" />
      </section>

      <div className="tab-row">
        <div className="segmented" role="group" aria-label="Show">
          <button type="button" aria-pressed={tab === "orders"} onClick={() => setTab("orders")}>
            Orders
          </button>
          <button type="button" aria-pressed={tab === "suppliers"} onClick={() => setTab("suppliers")}>
            Suppliers
          </button>
        </div>
      </div>

      {tab === "orders" ? (
        <>
          <section className="panel">
            <header className="with-action wrap">
              <div>
                <h2>On the way</h2>
                <p>Stock goes up when you receive an order.</p>
              </div>
              {!ordering && suppliers.length > 0 && products.length > 0 && (
                <button type="button" className="button" onClick={() => setOrdering(true)}>
                  New order
                </button>
              )}
            </header>
            {suppliers.length === 0 ? (
              supplierForm || (
                <EmptyState title="Add a supplier first">
                  {ordering ? "Then the order your planner suggested opens here. " : "Then you can order from them. "}
                  <button type="button" className="link plain" onClick={() => setEditing({})}>
                    Add supplier
                  </button>
                </EmptyState>
              )
            ) : products.length === 0 ? (
              <EmptyState title="No stocked products yet">Add a product first, then order it here.</EmptyState>
            ) : (
              ordering && (
                <NewOrder
                  suppliers={suppliers}
                  products={products}
                  start={start}
                  today={today()}
                  onCancel={() => {
                    setOrdering(false);
                    setStart([]);
                  }}
                  onSaved={(order) => {
                    setOrdering(false);
                    setStart([]);
                    notify(`${orderName(order)} saved`);
                    load();
                  }}
                />
              )
            )}
            {waiting.length > 0 ? (
              <ul className="orders">
                {waiting.map((order) => (
                  <WaitingOrder
                    key={order._id}
                    order={order}
                    products={products}
                    receiving={receivingId === order._id}
                    onReceive={() => setReceivingId(order._id)}
                    onClose={() => setReceivingId(null)}
                    onCancel={() => setCancelling(order)}
                    onReceived={(saved) => {
                      setReceivingId(null);
                      notify(`${orderName(saved)} added to stock`);
                      load();
                    }}
                    notify={notify}
                  />
                ))}
              </ul>
            ) : (
              suppliers.length > 0 && products.length > 0 && !ordering && <EmptyState title="No orders on the way">Orders you save wait here until they arrive.</EmptyState>
            )}
          </section>

          <section className="panel spaced-row">
            <header>
              <h2>Past orders</h2>
              {closed.length === 50 && <p>Latest 50</p>}
            </header>
            {closed.length === 0 ? (
              <EmptyState title="No past orders">Received and cancelled orders appear here.</EmptyState>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Items</th>
                      <th>Closed</th>
                      <th className="num">Total</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {closed.map((order) => {
                      const received = order.status === "received";
                      const short = received && order.items.some((item) => item.received < item.ordered);
                      return (
                        <tr key={order._id} className={received ? "" : "cancelled"}>
                          <td className="primary nowrap">
                            {orderName(order)}
                            <small>{order.supplierName}</small>
                          </td>
                          <td>{itemList(order.items, received ? "received" : "ordered")}</td>
                          <td className="nowrap">
                            {formatDateTime(order.closedAt)}
                            {order.closedBy && <small className="sub">{order.closedBy}</small>}
                          </td>
                          <td className="num strong">{order.total === null ? "–" : formatMoney(order.total)}</td>
                          <td>
                            <span className={`badge ${received ? (short ? "low" : "healthy") : "neutral"}`}>
                              {received ? (short ? "Received, short" : "Received") : "Cancelled"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : (
        <section className="panel">
          <header className="with-action wrap">
            <h2>Suppliers</h2>
            {!editing && (
              <button type="button" className="button" onClick={() => setEditing({})}>
                Add supplier
              </button>
            )}
          </header>
          {supplierForm}
          {suppliers.length === 0 ? (
            <EmptyState title="No suppliers yet">Add the people you buy stock from.</EmptyState>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th className="num">Bought</th>
                    <th className="num">Received</th>
                    <th className="num">On the way</th>
                    <th>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {suppliers.map((supplier) => (
                    <tr key={supplier._id}>
                      <td className="primary">
                        {supplier.name}
                        <small>{[supplier.phone, supplier.email].filter(Boolean).join(", ")}</small>
                      </td>
                      <td className="num strong">{formatMoney(supplier.bought)}</td>
                      <td className="num">{formatNumber(supplier.received)}</td>
                      <td className="num">{formatNumber(supplier.waiting)}</td>
                      <td className="action">
                        <button type="button" className="link plain" aria-label={`Edit ${supplier.name}`} onClick={() => setEditing(supplier)}>
                          Edit
                        </button>
                        <button type="button" className="link" aria-label={`Delete ${supplier.name}`} onClick={() => setDeleting(supplier)}>
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {cancelling && (
        <ConfirmDialog
          title={`Cancel ${orderName(cancelling)}?`}
          confirm="Cancel order"
          busyText="Cancelling…"
          keep="Keep order"
          onClose={() => setCancelling(null)}
          onConfirm={async () => {
            await cancelPurchase(cancelling._id);
            setCancelling(null);
            notify(`${orderName(cancelling)} cancelled`);
            load();
          }}
        >
          Your stock doesn't change. Tell {cancelling.supplierName} yourself.
        </ConfirmDialog>
      )}
      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.name}?`}
          confirm="Delete"
          busyText="Deleting…"
          keep="Keep"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteSupplier(deleting._id);
            setDeleting(null);
            notify(`${deleting.name} deleted`);
            load();
          }}
        >
          Their contact details are removed. Past orders stay, with the name. This can't be undone.
        </ConfirmDialog>
      )}
    </>
  );
}
