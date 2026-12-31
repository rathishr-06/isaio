import { formatDateTime, formatMoney, formatNumber } from "../format";
import { EmptyState } from "./ui";

export default function MyBills({ bills }) {
  return (
    <section className="panel spaced-row">
      <header>
        <h2>Bills</h2>
        {bills.length === 50 && <p>Latest 50</p>}
      </header>
      {bills.length === 0 && <EmptyState title="No bills yet">Bills made in your name appear here.</EmptyState>}
      <ul className="attention">
        {bills.map((bill) => (
          <li key={bill._id}>
            <div>
              <strong>{formatDateTime(bill.soldAt)}</strong>
              <span>{bill.items.map((item) => `${item.name} × ${formatNumber(item.quantity)}`).join(", ")}</span>
            </div>
            {bill.cancelled ? <span className="badge neutral">Cancelled</span> : <b>{formatMoney(bill.total)}</b>}
          </li>
        ))}
      </ul>
    </section>
  );
}
