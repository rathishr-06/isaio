import { useCallback, useEffect, useRef, useState } from "react";
import { getReport } from "../api";
import { EmptyState, ErrorNotice, LoadingBlock, StatCard } from "../components/ui";
import { formatDateTime, formatMoney, formatMonth, formatNumber } from "../format";
import { useMenu } from "../navigation";
import { downloadCsv } from "../reportFile";

const KINDS = [
  { id: "sales", label: "Sales", empty: "No sales in this period" },
  { id: "profit", label: "Profit", empty: "No sales or expenses in this period" },
  { id: "expenses", label: "Expenses", page: "Expenses", empty: "No expenses in this period" },
  { id: "purchases", label: "Purchases", page: "Suppliers", empty: "No orders received in this period" },
];
const ROWS_SHOWN = 31;

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const move = (key, { days = 0, months = 0 }) => {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + months, day + days)).toISOString().slice(0, 10);
};
const monthStart = (key) => `${key.slice(0, 7)}-01`;
// The Indian financial year starts on 1 April.
const yearStart = (key) => `${Number(key.slice(0, 4)) - (key.slice(5, 7) < "04" ? 1 : 0)}-04-01`;

const PERIODS = [
  ["today", "Today", (now) => [now, now]],
  ["month", "This month", (now) => [monthStart(now), now]],
  ["lastMonth", "Last month", (now) => [move(monthStart(now), { months: -1 }), move(monthStart(now), { days: -1 })]],
  ["last30", "Last 30 days", (now) => [move(now, { days: -29 }), now]],
  ["year", "This financial year", (now) => [yearStart(now), now]],
  ["lastYear", "Last financial year", (now) => [move(yearStart(now), { months: -12 }), move(yearStart(now), { days: -1 })]],
];

const dayFormat = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const formatFullDay = (key) => dayFormat.format(new Date(`${key}T00:00:00Z`));
const FORMATS = {
  money: formatMoney,
  number: formatNumber,
  percent: (value) => `${formatNumber(value)}%`,
  day: formatFullDay,
  month: (key) => formatMonth(key, "long"),
  text: (value) => value,
};
const show = (value, type) => (value === null || value === undefined || value === "" ? "–" : FORMATS[type](value));
const isNumeric = (type) => ["money", "number", "percent"].includes(type);

function ReportTable({ table, fileName }) {
  const [showAll, setShowAll] = useState(false);
  const { title, columns, rows, total } = table;
  if (rows.length === 0) return null;
  const visible = showAll ? rows : rows.slice(0, ROWS_SHOWN);

  return (
    <section className="panel report-table">
      <header className="with-action wrap">
        <h2>{title}</h2>
        <button type="button" className="button secondary small" aria-label={`Download ${title}`} onClick={() => downloadCsv(`${fileName} ${title}`, table)}>
          Download
        </button>
      </header>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.key} className={isNumeric(column.type) ? "num" : ""}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, index) => (
              // The rows of a finished report never move.
              <tr key={index}>
                {columns.map((column, i) => (
                  <td key={column.key} className={isNumeric(column.type) ? `num ${row[column.key] < 0 ? "negative" : ""}` : i === 0 ? "primary" : ""}>
                    {show(row[column.key], column.type)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              {columns.map((column, i) =>
                i === 0 ? (
                  <th key={column.key} scope="row">
                    Total
                  </th>
                ) : (
                  <td key={column.key} className={isNumeric(column.type) ? `num ${total[column.key] < 0 ? "negative" : ""}` : ""}>
                    {column.key in total ? show(total[column.key], column.type) : ""}
                  </td>
                ),
              )}
            </tr>
          </tfoot>
        </table>
      </div>
      {rows.length > ROWS_SHOWN && (
        <div className="order-foot">
          <p>
            {showAll ? `All ${formatNumber(rows.length)} rows` : `First ${ROWS_SHOWN} of ${formatNumber(rows.length)} rows`}. The total and the download
            cover all of them.
          </p>
          <button type="button" className="link plain" onClick={() => setShowAll(!showAll)}>
            {showAll ? "Show fewer" : "Show all"}
          </button>
        </div>
      )}
    </section>
  );
}

export default function Reports({ business }) {
  const menu = useMenu();
  const kinds = KINDS.filter((kind) => !kind.page || menu.has(kind.page));
  const [kindId, setKindId] = useState("sales");
  const [period, setPeriod] = useState("month");
  const [range, setRange] = useState(() => PERIODS[1][2](today()));
  const [report, setReport] = useState(null);
  const [failure, setFailure] = useState({}); // which report failed, and why
  const latest = useRef(0);
  const [from, to] = range;
  const problem = !from || !to ? "Choose a start and an end date." : from > to ? "The start date must be before the end date." : "";

  const wanted = `${kindId} ${from} ${to}`;
  const error = failure.key === wanted ? failure.message : "";

  const load = useCallback(() => {
    // Only the newest request may update the page, so a slow reply can't show the wrong report.
    const request = ++latest.current;
    if (problem) return;
    getReport(kindId, from, to)
      .then((result) => {
        if (request !== latest.current) return;
        setReport(result);
        setFailure({});
      })
      .catch((err) => request === latest.current && setFailure({ key: wanted, message: err.message }));
  }, [kindId, from, to, problem, wanted]);

  useEffect(load, [load]);

  const kind = kinds.find(({ id }) => id === kindId);
  const title = `${kind.label} report`;
  const current = !problem && report?.kind === kindId && report.from === from && report.to === to ? report : null;
  const hasRecords = current && (current.stats.some((stat) => typeof stat.value === "number" && stat.value !== 0) || current.notes.length > 1);
  const dates = from === to ? show(from, "day") : `${show(from, "day")} to ${show(to, "day")}`;

  return (
    <>
      <div className="report-bar">
        <div className="segmented" role="group" aria-label="Report">
          {kinds.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={kindId === id} onClick={() => setKindId(id)}>
              {label}
            </button>
          ))}
        </div>
        <label>
          Period
          <select
            value={period}
            onChange={(event) => {
              setPeriod(event.target.value);
              const preset = PERIODS.find(([id]) => id === event.target.value);
              if (preset) setRange(preset[2](today()));
            }}
          >
            {PERIODS.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
            <option value="custom">Choose dates</option>
          </select>
        </label>
        {period === "custom" && (
          <>
            <label>
              From
              <input type="date" max={today()} value={from} onChange={(event) => setRange([event.target.value, to])} />
            </label>
            <label>
              To
              <input type="date" max={today()} value={to} onChange={(event) => setRange([from, event.target.value])} />
            </label>
          </>
        )}
        <button type="button" className="button secondary" disabled={!hasRecords} onClick={() => window.print()}>
          Print or save as PDF
        </button>
      </div>

      {problem || error ? (
        <ErrorNotice message={problem || error} onRetry={problem ? undefined : load} />
      ) : !current ? (
        <LoadingBlock label="Making the report" />
      ) : (
        <div className="stack" key={wanted}>
          <div className="report-title">
            <h2>
              <span className="print-only">{business.name}, </span>
              {title}
            </h2>
            <p>
              {dates}
              <span className="print-only">. Made {formatDateTime(current.madeAt)}</span>
            </p>
          </div>
          {hasRecords ? (
            <>
              <section className="stats" aria-label={title}>
                {current.stats.map((stat) => (
                  <StatCard key={stat.label} label={stat.label} value={show(stat.value, stat.type)} note={stat.note} tone={stat.label === "Net loss" ? "bad" : undefined} />
                ))}
              </section>
              {current.notes.map((note) => (
                <p key={note} className="report-note">
                  {note}
                </p>
              ))}
              {current.tables.map((table) => (
                <ReportTable key={table.title} table={table} fileName={`${business.name} ${kind.label} ${from} to ${to}`} />
              ))}
            </>
          ) : (
            <section className="panel">
              <EmptyState title={kind.empty}>Choose another period above.</EmptyState>
            </section>
          )}
        </div>
      )}
    </>
  );
}
