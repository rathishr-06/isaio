import { formatDateTime, formatMoney, formatNumber } from "../format";
import { EmptyState } from "./ui";

const STATUS = { billed: ["healthy", "Billed"], billCancelled: ["low", "Bill cancelled"], cancelled: ["neutral", "Cancelled"] };
const list = (items) => items.map((item) => `${item.name} × ${formatNumber(item.quantity)}`).join(", ");

export default function PastOrders({ orders }) {
  return (
    <section className="panel">
      <header>
        <h2>Past orders</h2>
        {orders.length === 50 && <p>Latest 50</p>}
      </header>
      {orders.length === 0 ? (
        <EmptyState title="No past orders">Billed and cancelled orders appear here.</EmptyState>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Order</th>
                <th>Items</th>
                <th>Closed</th>
                <th>Status</th>
                <th className="num">Bill</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order._id} className={order.status === "billed" ? "" : "cancelled"}>
                  <td className="primary nowrap">
                    {order.place}
                    <small>Order {formatNumber(order.number)}</small>
                  </td>
                  <td>
                    {list(order.items) || "Nothing"}
                    {order.removed.length > 0 && <small className="sub">Taken off: {order.removed.map((item) => `${item.name} × ${formatNumber(item.quantity)}${item.by && ` by ${item.by}`}`).join(", ")}</small>}
                  </td>
                  <td className="nowrap">
                    {formatDateTime(order.closedAt)}
                    <small className="sub">{order.closedBy}</small>
                  </td>
                  <td>
                    <span className={`badge ${STATUS[order.status][0]}`}>{STATUS[order.status][1]}</span>
                  </td>
                  <td className="num strong">{order.total === null ? "–" : formatMoney(order.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
