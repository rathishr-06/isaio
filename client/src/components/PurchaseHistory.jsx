import { formatDateTime, formatMoney, formatNumber } from "../format";
import { EmptyState } from "./ui";

const LIMIT = 50; // the server sends the latest 50

function describeItems(items) {
  return items.map((item) => `${item.name} × ${formatNumber(item.quantity)}`).join(", ");
}

export default function PurchaseHistory({ sales, word }) {
  return (
    <section className="panel">
      <header>
        <h2>Purchase history</h2>
        {sales.length === LIMIT && <p>Latest {LIMIT}</p>}
      </header>
      {sales.length === 0 ? (
        <EmptyState title="No purchases yet">Choose this {word} when you record a sale, and it appears here.</EmptyState>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Items</th>
                <th>Sold by</th>
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {sales.map((sale) => (
                <tr key={sale._id} className={sale.cancelledAt ? "cancelled" : ""}>
                  <td className="nowrap">{formatDateTime(sale.soldAt)}</td>
                  <td>
                    {describeItems(sale.items)}{" "}
                    {sale.cancelledAt && <span className="badge neutral">Cancelled</span>}
                  </td>
                  <td>{sale.employeeName || "–"}</td>
                  <td className="num strong">{formatMoney(sale.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
