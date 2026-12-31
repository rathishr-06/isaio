import { useEffect, useState } from "react";
import { useMenu } from "../navigation";
import { getSimulation } from "../api";
import { formatMoney } from "../format";
import { ErrorNotice } from "./ui";

const SLIDERS = [
  ["price", "All prices"],
  ["volume", "Number of sales"],
  ["expense", "Expenses"],
];
const START = { price: 0, volume: 0, expense: 0 };
const signed = (value) => (value < 0 ? `−${formatMoney(-value)}` : formatMoney(value));
const percent = (value) => `${value > 0 ? "+" : ""}${value}%`;

export default function Simulator() {
  const menu = useMenu();
  const [changes, setChanges] = useState(START);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    // Waits for a pause in sliding.
    const timer = setTimeout(() => {
      getSimulation(changes)
        .then((data) => {
          if (!current) return;
          setResult(data);
          setError("");
        })
        .catch((err) => current && setError(err.message));
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [changes]);

  const rows = result?.status === "ok" && [
    ["Revenue", result.now.revenue, result.then.revenue],
    ["Cost of items sold", result.now.cost, result.then.cost],
    ["Expenses", result.now.expenses, result.then.expenses],
  ];

  return (
    <section className="panel" id="simulator">
      <header className="with-action wrap">
        <div>
          <h2>What-if business simulator</h2>
          <p>Move a slider to see your profit change. Nothing in your records changes.</p>
        </div>
        <button type="button" className="button secondary small" onClick={() => setChanges(START)}>
          Reset
        </button>
      </header>
      {error && <ErrorNotice message={error} />}
      {result?.status === "noSales" && <p className="hint">Record some sales first. The simulator starts from your real figures.</p>}
      {result?.status === "noCost" && (
        <p className="hint">Add a cost price first, on the {menu.label("Products")} page: {result.missingCost.slice(0, 5).join(", ")}.</p>
      )}
      {rows && (
        <div className="what-if">
          <div className="stacked-form">
            {SLIDERS.map(([key, label]) => (
              <label key={key}>
                <span>
                  {label} <b>{percent(changes[key])}</b>
                </span>
                <input
                  type="range"
                  min="-50"
                  max="50"
                  step="5"
                  value={changes[key]}
                  aria-valuetext={`${changes[key]} percent`}
                  onChange={(event) => setChanges({ ...changes, [key]: Number(event.target.value) })}
                />
              </label>
            ))}
          </div>
          <div className="what-if-result" aria-live="polite">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{result.label}</th>
                    <th className="num">Now</th>
                    <th className="num">Then</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(([label, now, then]) => (
                    <tr key={label}>
                      <td>{label}</td>
                      <td className="num">{formatMoney(now)}</td>
                      <td className="num">{formatMoney(then)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className="primary">Net profit</td>
                    <td className="num strong">{signed(result.now.net)}</td>
                    <td className="num strong">{signed(result.then.net)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="verdict">
              {result.difference === 0
                ? "Same profit as now. "
                : `You would earn ${formatMoney(Math.abs(result.difference))} ${result.difference > 0 ? "more" : "less"}. `}
              {result.breakEven === null
                ? "The goods would earn nothing, so no amount of sales covers your costs."
                : `Sales of ${formatMoney(result.breakEven)} would cover all costs.`}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
