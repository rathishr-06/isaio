import { formatDay, formatMoney } from "../format";
import { EmptyState } from "./ui";

const KINDS = {
  duplicate: {
    label: "Paid twice?",
    className: "badge out",
    detail: (leak) => `Same amount entered twice within 3 days, last on ${formatDay(leak.date)}`,
  },
  high: {
    label: "Higher than usual",
    className: "badge low",
    detail: (leak) => `${formatMoney(leak.paid)} on ${formatDay(leak.date)}, usually about ${formatMoney(leak.usual)}`,
  },
  frequent: {
    label: "Adds up",
    className: "badge low",
    detail: (leak) => `${leak.times} payments in 30 days`,
  },
};

export default function LeakDetector({ leaks }) {
  return (
    <section className="panel">
      <header>
        <h2>Expense leak detector</h2>
        <p>Expenses from the last 30 days that are worth checking.</p>
      </header>
      {leaks.length === 0 ? (
        <EmptyState title="No leaks found">
          Double payments, unusually high bills and small payments that add up appear here.
        </EmptyState>
      ) : (
        <ul className="checks">
          {leaks.map((leak) => (
            <li key={`${leak.type}-${leak.category}-${leak.title}-${leak.date}`}>
              <span className={KINDS[leak.type].className}>{KINDS[leak.type].label}</span>
              <div>
                <strong>{leak.title}</strong>
                <span>{KINDS[leak.type].detail(leak)}</span>
              </div>
              <b>{formatMoney(leak.amount)}</b>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
