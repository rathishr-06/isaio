import { formatDay } from "../format";
import { useMenu } from "../navigation";

export default function Briefing({ briefing, onNavigate }) {
  const checkExpenses = useMenu().has("Expenses") && briefing.leaks > 0;
  return (
    <section className="panel briefing">
      <header>
        <h2>Daily business briefing</h2>
        <p>{formatDay(briefing.date)}</p>
      </header>
      <ul>
        {briefing.lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {(briefing.highRisks.length > 0 || checkExpenses) && (
        <div className="briefing-actions">
          {briefing.highRisks.length > 0 && (
            <button type="button" className="button secondary small" onClick={() => onNavigate("Planner", "risks")}>
              See risks
            </button>
          )}
          {checkExpenses && (
            <button type="button" className="button secondary small" onClick={() => onNavigate("Expenses")}>
              Check expenses
            </button>
          )}
        </div>
      )}
    </section>
  );
}
