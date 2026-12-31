import { formatDate, formatDateTime, formatMoney, formatNumber } from "../format";
import { useMenu } from "../navigation";
import { EmptyState } from "./ui";

const LIMIT = 50; // the server sends the latest 50

// "Milk × 2", or "Monthly plan × 1, until 14 Feb" for a membership
function describeItem(item) {
  const text = `${item.name} × ${formatNumber(item.quantity)}`;
  return item.endsOn ? `${text}, until ${formatDate(item.endsOn)}` : text;
}

function SaleRow({ sale, staffView, showCustomer, onCancel }) {
  return (
    <tr className={sale.cancelledAt ? "cancelled" : ""}>
      <td className="nowrap">{formatDateTime(sale.soldAt)}</td>
      <td>{sale.items.map(describeItem).join(", ")}</td>
      {showCustomer && <td>{sale.customer?.name || "–"}</td>}
      {!staffView && <td>{sale.employeeName || "–"}</td>}
      <td className="num">{formatNumber(sale.units)}</td>
      <td className="num strong">{formatMoney(sale.total)}</td>
      <td className="action">
        {sale.cancelledAt && <span className="badge neutral">Cancelled</span>}
        {sale.cancelledAt && sale.cancelReason && <small>{sale.cancelReason}</small>}
        {!sale.cancelledAt && !staffView && (
          <button
            type="button"
            className="link"
            aria-label={`Cancel the ${formatMoney(sale.total)} sale from ${formatDateTime(sale.soldAt)}`}
            onClick={() => onCancel(sale)}
          >
            Cancel sale
          </button>
        )}
      </td>
    </tr>
  );
}

// Staff see their own sales and can't cancel them.
export default function SalesHistory({ sales, staffView, onCancel }) {
  const { customerWord } = useMenu(); // customer, patient or member, or nothing if the business doesn't use them
  const customerTitle = customerWord && customerWord[0].toUpperCase() + customerWord.slice(1);

  return (
    <section className="panel">
      <header>
        <h2>{staffView ? "Your sales" : "Sales history"}</h2>
        {sales.length === LIMIT && <p>Latest {LIMIT} sales</p>}
      </header>
      {sales.length === 0 ? (
        <EmptyState title="No sales yet">Completed sales appear here.</EmptyState>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Items</th>
                {customerWord && <th>{customerTitle}</th>}
                {!staffView && <th>Sold by</th>}
                <th className="num">Units</th>
                <th className="num">Total</th>
                <th>
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {sales.map((sale) => (
                <SaleRow
                  key={sale._id}
                  sale={sale}
                  staffView={staffView}
                  showCustomer={Boolean(customerWord)}
                  onCancel={onCancel}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
