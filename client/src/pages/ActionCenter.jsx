import { useCallback, useEffect, useState } from "react";
import { getActionCenter } from "../api";
import { isOwner } from "../access";
import DecisionDialog from "../components/DecisionDialog";
import { EmptyState, ErrorNotice, LoadingBlock, SeverityBadge } from "../components/ui";
import { formatDateTime, formatMoney, formatNumber } from "../format";
import { useMenu } from "../navigation";

const APPROVE = { setPrice: "Approve new price", addStock: "Approve order", deleteExpense: "Delete extra entry" };
const STATUS = {
  done: { label: "Done and checked", className: "badge healthy" },
  failed: { label: "Failed", className: "badge out" },
  rejected: { label: "Rejected", className: "badge neutral" },
  resolved: { label: "Handled by you", className: "badge healthy" },
  cancelled: { label: "Order cancelled", className: "badge neutral" },
  approved: { label: "In progress", className: "badge low" },
  executed: { label: "Being checked", className: "badge low" },
};
const EVENTS = { approved: "Approved", rejected: "Rejected", resolved: "Marked as done", cancelled: "Cancelled", executed: "Carried out", verified: "Checked", failed: "Failed" };
const SAID = { waiting: "Order approved. Tell the app when it arrives", rejected: "Rejected", resolved: "Marked as done", cancelled: "Order cancelled" };

function Steps({ steps }) {
  return (
    <ol className="steps">
      {steps.map((step) => (
        <li key={`${step.event}-${step.at}`}>
          <b>{EVENTS[step.event]}</b> by {step.by}, {formatDateTime(step.at)}
          {step.detail && <span>{step.detail}</span>}
        </li>
      ))}
    </ol>
  );
}

function Recommendation({ item, canDecide, onDecide, onNavigate }) {
  const menu = useMenu();
  return (
    <li>
      <div className="action-head">
        <SeverityBadge severity={item.severity} />
        <h3>{item.title}</h3>
        {item.amount > 0 && (
          <p className="amount">
            <b>{formatMoney(item.amount)}</b> {item.amountLabel}
          </p>
        )}
      </div>
      <dl>
        <dt>Why</dt>
        <dd>{item.why}</dd>
        <dt>What to do</dt>
        <dd>{item.how}</dd>
        {item.gain && (
          <>
            <dt>Result</dt>
            <dd>{item.gain}</dd>
          </>
        )}
        <dt>If ignored</dt>
        <dd>{item.ignored}</dd>
      </dl>
      <details>
        <summary>See the figures</summary>
        <p>{item.found}</p>
        {item.evidence.length > 0 && (
          <ul className="evidence">
            {item.evidence.map((row) => (
              <li key={row.label}>
                <span>{row.label}</span>
                <strong>{row.value}</strong>
              </li>
            ))}
          </ul>
        )}
      </details>
      <div className="action-buttons">
        {canDecide && item.action && (
          <button type="button" className="button small" onClick={() => onDecide("approve", item)}>
            {APPROVE[item.action.kind]}
          </button>
        )}
        {canDecide && (
          <>
            <button type="button" className="button secondary small" onClick={() => onDecide("resolve", item)}>
              Mark as done
            </button>
            <button type="button" className="button secondary small" onClick={() => onDecide("reject", item)}>
              Reject
            </button>
          </>
        )}
        {menu.has(item.page) && (
          <button type="button" className="link plain" onClick={() => onNavigate(item.page)}>
            Open {menu.label(item.page)}
          </button>
        )}
      </div>
    </li>
  );
}

export default function ActionCenter({ user, onNavigate, notify }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [deciding, setDeciding] = useState(null); // { step, item }
  const canDecide = isOwner(user);

  const load = useCallback(
    () =>
      getActionCenter()
        .then((result) => {
          setData(result);
          setError("");
        })
        .catch((err) => setError(err.message)),
    [],
  );

  useEffect(() => {
    load();
  }, [load]);

  if (!data) return error ? <ErrorNotice message={error} onRetry={load} /> : <LoadingBlock label="Checking your business" />;

  const decide = (step, item) => setDeciding({ step, item });
  const { recommendations, waiting, history } = data;

  return (
    <div className="stack">
      {error && <ErrorNotice message={error} onRetry={load} />}

      <section className="panel">
        <header>
          <h2>What needs your attention</h2>
          <p>{canDecide ? "Nothing changes until you approve it." : "Only the owner can approve or reject these."}</p>
        </header>
        {recommendations.length === 0 ? (
          <EmptyState title="Nothing needs you right now">Recommendations appear here when your figures show something worth acting on.</EmptyState>
        ) : (
          <ul className="action-list">
            {recommendations.map((item) => (
              <Recommendation key={item.key} item={item} canDecide={canDecide} onDecide={decide} onNavigate={onNavigate} />
            ))}
          </ul>
        )}
      </section>

      {waiting.length > 0 && (
        <section className="panel">
          <header>
            <h2>Orders on the way</h2>
            <p>Your stock goes up only when you say the goods arrived.</p>
          </header>
          <ul className="checks orders">
            {waiting.map((item) => (
              <li key={item.id}>
                <div>
                  <strong>
                    {formatNumber(item.action.value)} {item.action.name}
                  </strong>
                  <span>
                    Approved by {item.steps[0].by}, {formatDateTime(item.steps[0].at)}
                  </span>
                </div>
                <div className="action-buttons">
                  <button type="button" className="button small" onClick={() => decide("receive", item)}>
                    It arrived
                  </button>
                  {canDecide && (
                    <button type="button" className="button secondary small" onClick={() => decide("cancel", item)}>
                      Cancel order
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel">
        <header>
          <h2>Decision history</h2>
          <p>{history.length === 50 ? "Latest 50 decisions. " : ""}Who decided, what changed and whether it worked. It can't be edited.</p>
        </header>
        {history.length === 0 ? (
          <EmptyState title="No decisions yet">Everything you approve or reject is kept here.</EmptyState>
        ) : (
          <ul className="history">
            {history.map((item) => (
              <li key={item.id}>
                <details>
                  <summary>
                    <span className={STATUS[item.status].className}>{STATUS[item.status].label}</span>
                    <strong>{item.title}</strong>
                    <time>{formatDateTime(item.updatedAt)}</time>
                  </summary>
                  <p>{item.why}</p>
                  <Steps steps={item.steps} />
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>

      {deciding && (
        <DecisionDialog
          {...deciding}
          onClose={() => {
            setDeciding(null);
            load();
          }}
          onDecided={(result) => {
            setDeciding(null);
            notify(SAID[result.status] || result.result);
            load();
          }}
        />
      )}
    </div>
  );
}
