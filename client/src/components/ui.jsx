const STATUS = {
  healthy: { label: "In stock", mark: "✓" },
  low: { label: "Low stock", mark: "!" },
  out: { label: "Out of stock", mark: "×" },
  service: { label: "Service", mark: "•" },
};

export function StatusBadge({ status }) {
  return (
    <span className={`badge ${status}`}>
      <b aria-hidden="true">{STATUS[status].mark}</b>
      {STATUS[status].label}
    </span>
  );
}

const SEVERITY = {
  critical: { label: "Critical", className: "badge critical" },
  high: { label: "High", className: "badge out" },
  medium: { label: "Medium", className: "badge low" },
  low: { label: "Low", className: "badge neutral" },
};

export function SeverityBadge({ severity }) {
  return <span className={SEVERITY[severity].className}>{SEVERITY[severity].label}</span>;
}

export function StatCard({ label, value, note, tone }) {
  return (
    <div className={`stat ${tone || ""}`}>
      <p>{label}</p>
      <strong>{value}</strong>
      <span>{note}</span>
    </div>
  );
}

export function ErrorNotice({ message, onRetry }) {
  return (
    <div className="notice error" role="alert">
      <span>{message}</span>
      {onRetry && (
        <button type="button" className="button secondary small" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}

export function LoadingBlock({ label = "Loading" }) {
  return (
    <div className="loading" role="status">
      <i className="spinner" />
      {label}
    </div>
  );
}

// One measure, so one colour. Every bar shows its name and value as text.
export function BarList({ items, format }) {
  const max = Math.max(...items.map((item) => item.value), 0);
  return (
    <ul className="bar-list">
      {items.map((item) => (
        <li key={item.name} title={`${item.name}: ${format(item.value)} · ${item.detail}`}>
          <div>
            <span>{item.name}</span>
            <strong>{format(item.value)}</strong>
          </div>
          <div className="bar-track">
            <i style={{ width: `${max > 0 ? (item.value / max) * 100 : 0}%` }} />
          </div>
          <small>{item.detail}</small>
        </li>
      ))}
    </ul>
  );
}
