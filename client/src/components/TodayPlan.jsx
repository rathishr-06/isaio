import { formatMoney } from "../format";
import { useMenu } from "../navigation";
import { EmptyState } from "./ui";

// What each action button opens. "Planner" actions open the part that helps with them.
const BUTTONS = { order: "See order list", belowCost: "Try a price", idle: "Try a price" };

export default function TodayPlan({ plan, onNavigate }) {
  const menu = useMenu();
  return (
    <section className="panel plan">
      <header>
        <h2>Today's plan</h2>
        <p>What most needs doing, worked out from your sales, stock and expenses.</p>
      </header>
      {plan.length === 0 ? (
        <EmptyState title="Nothing urgent today">Stock, prices and spending look fine.</EmptyState>
      ) : (
        <ol>
          {plan.map((action) => (
            <li key={action.id}>
              <div>
                <strong>{action.title}</strong>
                <span>{action.detail}</span>
              </div>
              {action.amount > 0 && (
                <p>
                  <b>{formatMoney(action.amount)}</b>
                  <span>{action.amountLabel}</span>
                </p>
              )}
              {menu.has(action.page) && (
                <button
                  type="button"
                  className="button secondary small"
                  onClick={() => onNavigate(action.page, ["belowCost", "idle"].includes(action.id) ? "what-if" : undefined)}
                >
                  {BUTTONS[action.id] || `Open ${menu.label(action.page)}`}
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
