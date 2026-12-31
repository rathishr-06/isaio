import { useState } from "react";
import { formatMoney } from "../format";

// One measure over time or by hour. Hover, focus or tap a column to read its exact value.
export default function ColumnChart({ points, label, format = formatMoney }) {
  const [active, setActive] = useState(null);
  const max = Math.max(...points.map((p) => p.value), 0);
  const total = points.reduce((sum, p) => sum + p.value, 0);
  const shown = points[active];

  return (
    <figure className="column-chart">
      <figcaption aria-live="polite">
        {shown ? (
          <>
            <strong>{format(shown.value)}</strong> {shown.fullLabel}, {shown.detail}
          </>
        ) : (
          <>
            <strong>{format(total)}</strong> {label}
          </>
        )}
      </figcaption>
      <div className="plot" onMouseLeave={() => setActive(null)}>
        {points.map((point, index) => (
          <button
            key={point.key}
            type="button"
            className={active === index ? "active" : ""}
            aria-label={`${point.fullLabel}: ${format(point.value)}, ${point.detail}`}
            onMouseEnter={() => setActive(index)}
            onFocus={() => setActive(index)}
            onBlur={() => setActive(null)}
            onClick={() => setActive(index)}
          >
            <span className="column">
              <i style={{ height: `${max > 0 ? (point.value / max) * 100 : 0}%` }} />
            </span>
            <small>{point.label}</small>
          </button>
        ))}
      </div>
    </figure>
  );
}
