import { useMenu } from "../navigation";

const LEVELS = {
  high: { label: "High", className: "badge out" },
  medium: { label: "Watch", className: "badge low" },
  low: { label: "Low", className: "badge healthy" },
  unknown: { label: "No data yet", className: "badge neutral" },
};

export default function RiskRadar({ risks, onNavigate }) {
  const menu = useMenu();
  return (
    <section className="panel" id="risks">
      <header>
        <h2>Business risk radar</h2>
        <p>What could hurt your business, most serious first.</p>
      </header>
      <ul className="checks">
        {risks.map((risk) => (
          <li key={risk.id}>
            <span className={LEVELS[risk.level].className}>{LEVELS[risk.level].label}</span>
            <div>
              <strong>{risk.title}</strong>
              <span>{risk.detail}</span>
            </div>
            {["high", "medium"].includes(risk.level) && menu.has(risk.page) && (
              <button type="button" className="link plain" onClick={() => onNavigate(risk.page, "order")}>
                {risk.page === "Planner" ? "See stock" : `Open ${menu.label(risk.page)}`}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
