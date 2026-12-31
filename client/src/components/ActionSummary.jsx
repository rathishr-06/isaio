import { formatMoney } from "../format";
import { EmptyState, SeverityBadge } from "./ui";

// The most serious recommendations, shown first on the dashboard
export default function ActionSummary({ recommendations, onOpen }) {
  const shown = recommendations.slice(0, 3);
  return (
    <section className="panel action-summary">
      <header>
        <h2>What needs your attention today</h2>
        <p>{recommendations.length > shown.length ? `The ${shown.length} most serious of ${recommendations.length}` : "Most serious first"}</p>
      </header>
      {shown.length === 0 ? (
        <EmptyState title="Nothing needs you right now">Recommendations appear here when your figures show something worth acting on.</EmptyState>
      ) : (
        <ul className="checks">
          {shown.map((item) => (
            <li key={item.key}>
              <SeverityBadge severity={item.severity} />
              <div>
                <strong>{item.title}</strong>
                <span>{item.why}</span>
              </div>
              {item.amount > 0 && (
                <p className="amount">
                  <b>{formatMoney(item.amount)}</b> {item.amountLabel}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="button" onClick={onOpen}>
        Open Action Center
      </button>
    </section>
  );
}
