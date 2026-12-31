import { useState } from "react";
import { formatDay, formatMonth } from "../format";
import ColumnChart from "./ColumnChart";

// Money over time, by day or by month. valueKey and countKey name the fields to read;
// noun is the singular and plural of what is counted, such as ["sale", "sales"].
export default function TrendChart({ title, daily, monthly, valueKey, countKey, noun }) {
  const [view, setView] = useState("daily");
  const isDaily = view === "daily";
  const points = (isDaily ? daily : monthly).map((row, index) => ({
    key: row.key,
    value: row[valueKey],
    detail: `${row[countKey]} ${row[countKey] === 1 ? noun[0] : noun[1]}`,
    // Every other day keeps the axis readable on phones.
    label: isDaily ? (index % 2 === 1 ? formatDay(row.key) : "") : formatMonth(row.key),
    fullLabel: isDaily ? formatDay(row.key) : formatMonth(row.key, "long"),
  }));

  return (
    <section className="panel">
      <header className="with-action">
        <h2>{title}</h2>
        <div className="segmented" role="group" aria-label={`${title} chart period`}>
          <button type="button" aria-pressed={isDaily} onClick={() => setView("daily")}>
            Daily
          </button>
          <button type="button" aria-pressed={!isDaily} onClick={() => setView("monthly")}>
            Monthly
          </button>
        </div>
      </header>
      <ColumnChart key={view} points={points} label={isDaily ? "in the last 14 days" : "in the last 6 months"} />
    </section>
  );
}
