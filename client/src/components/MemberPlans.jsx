import { useCallback, useEffect, useState } from "react";
import { cancelMemberPlan, getMemberPlans } from "../api";
import { formatDate } from "../format";
import ConfirmDialog from "./ConfirmDialog";
import { EmptyState, ErrorNotice, LoadingBlock } from "./ui";

// Every plan one person has had
export default function MemberPlans({ person, notify, onBack }) {
  const [plans, setPlans] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    getMemberPlans(person.customerId)
      .then((data) => {
        setPlans(data);
        setError("");
      })
      .catch((err) => setError(err.message));
  }, [person.customerId]);

  useEffect(load, [load]);

  return (
    <>
      <button type="button" className="link plain back" onClick={onBack}>
        Back to the list
      </button>
      {error && <ErrorNotice message={error} onRetry={load} />}
      <section className="panel">
        <header>
          <h2>{person.name}</h2>
          <p>{person.phone || "No phone number"}</p>
        </header>
        {!plans ? (
          !error && <LoadingBlock label="Loading plans" />
        ) : plans.length === 0 ? (
          <EmptyState title="No plans yet">Plans appear here once one is recorded.</EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Plan</th>
                    <th>From</th>
                    <th>Until</th>
                    <th>Payment</th>
                    <th>
                      <span className="sr-only">Action</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {plans.map((plan) => (
                    <tr key={plan._id} className={plan.cancelledAt ? "cancelled" : ""}>
                      <td className="primary">{plan.planName}</td>
                      <td className="nowrap">{formatDate(plan.startsOn)}</td>
                      <td className="nowrap">{formatDate(plan.endsOn)}</td>
                      <td>{plan.sale ? "Recorded as a sale" : "Paid before using this app"}</td>
                      <td className="action">
                        {plan.cancelledAt ? (
                          <span className="badge neutral">Cancelled</span>
                        ) : (
                          !plan.sale && (
                            <button type="button" className="link" aria-label={`Cancel ${plan.planName} from ${formatDate(plan.startsOn)}`} onClick={() => setCancelling(plan)}>
                              Cancel plan
                            </button>
                          )
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {plans.some((plan) => plan.sale && !plan.cancelledAt) && (
              <p className="footnote">To cancel a plan with a payment, cancel its sale. The plan ends with it.</p>
            )}
          </>
        )}
      </section>
      {cancelling && (
        <ConfirmDialog
          title={`Cancel ${cancelling.planName}?`}
          confirm="Cancel plan"
          busyText="Cancelling…"
          keep="Keep plan"
          onClose={() => setCancelling(null)}
          onConfirm={async () => {
            await cancelMemberPlan(cancelling._id);
            setCancelling(null);
            notify("Plan cancelled");
            load();
          }}
        >
          {person.name} loses the days from {formatDate(cancelling.startsOn)} to {formatDate(cancelling.endsOn)}. No money is affected.
        </ConfirmDialog>
      )}
    </>
  );
}
