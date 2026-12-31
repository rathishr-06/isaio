import { formatDate } from "../format";
import { EmptyState } from "./ui";

const STATUS = {
  active: ["healthy", "Active"],
  upcoming: ["service", "Starts later"],
  ended: ["out", "Ended"],
  cancelled: ["neutral", "Cancelled"],
};

export default function MyPlans({ plans }) {
  return (
    <section className="panel spaced-row">
      <header>
        <h2>Plans</h2>
      </header>
      {plans.length === 0 && <EmptyState title="No plans yet">Your membership plans appear here.</EmptyState>}
      <ul className="attention">
        {plans.map((plan) => (
          <li key={plan._id}>
            <div>
              <strong>{plan.name}</strong>
              <span>
                {formatDate(plan.startsOn)} to {formatDate(plan.endsOn)}
              </span>
            </div>
            <span className={`badge ${STATUS[plan.status][0]}`}>{STATUS[plan.status][1]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
