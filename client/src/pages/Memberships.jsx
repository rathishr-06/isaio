import { useCallback, useEffect, useRef, useState } from "react";
import { getEmployees, getMemberships } from "../api";
import EnrollForm from "../components/EnrollForm";
import Icon from "../components/Icon";
import MemberPlans from "../components/MemberPlans";
import PlanForm from "../components/PlanForm";
import { EmptyState, ErrorNotice, LoadingBlock, StatCard } from "../components/ui";
import { daysLeftText, formatDate, formatMoney, formatNumber } from "../format";
import { useMenu } from "../navigation";

const STATUS = {
  ending: ["low", "Ending soon"],
  expired: ["out", "Ended"],
  active: ["healthy", "Active"],
  upcoming: ["neutral", "Not started"],
};
const PAGE = 100;
const lasts = ({ count, unit }) => `${formatNumber(count)} ${unit}${count === 1 ? "" : "s"}`;
const people = (rows, ...statuses) => new Set(rows.filter((row) => statuses.includes(row.status)).map((row) => row.customerId));

export default function Memberships({ notify }) {
  const menu = useMenu();
  const word = menu.customerWord;
  const hasEmployees = menu.has("Employees");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("members");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [enrolling, setEnrolling] = useState(null); // null: closed, {}: anyone, or who and what to renew
  const [planForm, setPlanForm] = useState(null); // null: closed, {}: new, otherwise the plan or service
  const [open, setOpen] = useState(null);
  const top = useRef(null);

  const load = useCallback(() => {
    Promise.all([getMemberships(), hasEmployees ? getEmployees() : { staff: [] }])
      .then(([memberships, { staff }]) => {
        setData({ ...memberships, staff: staff.filter((person) => person.active) });
        setError("");
      })
      .catch((err) => setError(err.message));
  }, [hasEmployees]);

  useEffect(load, [load]);

  if (!data) return error ? <ErrorNotice message={error} onRetry={load} /> : <LoadingBlock label="Loading memberships" />;
  if (open) {
    return (
      <MemberPlans
        person={open}
        notify={notify}
        onBack={() => {
          setOpen(null);
          load();
        }}
      />
    );
  }

  const { plans, services, members, staff, today } = data;
  const active = people(members, "active", "ending");
  const lapsed = [...people(members, "expired")].filter((id) => !active.has(id)).length;
  const ending = people(members, "ending").size;
  const query = search.trim().toLowerCase();
  const found = members.filter((row) => (!status || row.status === status) && `${row.name} ${row.phone} ${row.planName}`.toLowerCase().includes(query));
  const visible = showAll ? found : found.slice(0, PAGE);

  function openPlans(form) {
    setTab("plans");
    setPlanForm(form);
  }

  return (
    <>
      {error && <ErrorNotice message={error} onRetry={load} />}
      <section className="stats three" aria-label="Memberships">
        <StatCard label={`Active ${word}s`} value={formatNumber(active.size)} note="With a plan running today" />
        <StatCard label="Ending in 7 days" value={formatNumber(ending)} note="Remind them to renew" tone={ending ? "warn" : ""} />
        <StatCard label="Ended, not renewed" value={formatNumber(lapsed)} note="No other plan running" tone={lapsed ? "bad" : ""} />
      </section>

      <div className="tab-row" ref={top}>
        <div className="segmented" role="group" aria-label="Show">
          <button type="button" aria-pressed={tab === "members"} onClick={() => setTab("members")}>
            {word[0].toUpperCase() + word.slice(1)}s
          </button>
          <button type="button" aria-pressed={tab === "plans"} onClick={() => setTab("plans")}>
            Plans
          </button>
        </div>
      </div>

      {tab === "members" ? (
        <section className="panel">
          {plans.length === 0 ? (
            <EmptyState
              title="Add a plan first"
              action={
                <button type="button" className="button" onClick={() => openPlans(services.length > 0 ? null : {})}>
                  Set up plans
                </button>
              }
            >
              For example 1 month or 1 year, with its fee.
            </EmptyState>
          ) : (
            <>
              <div className="toolbar">
                <label className="search">
                  <Icon name="search" size={18} />
                  <input type="search" aria-label="Search" placeholder="Search name, phone or plan" value={search} onChange={(event) => setSearch(event.target.value)} />
                </label>
                <select aria-label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
                  <option value="">All statuses</option>
                  {Object.entries(STATUS).map(([value, [, label]]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                {!enrolling && (
                  <button type="button" className="button" onClick={() => setEnrolling({})}>
                    Add membership
                  </button>
                )}
              </div>
              {enrolling && (
                <EnrollForm
                  key={enrolling.key || "new"}
                  word={word}
                  plans={plans}
                  staff={staff}
                  start={enrolling}
                  today={today}
                  onCancel={() => setEnrolling(null)}
                  onSaved={(person, saved) => {
                    setEnrolling(null);
                    notify(`${person.name}: ${saved.planName} until ${formatDate(saved.endsOn)}`);
                    load();
                  }}
                />
              )}
            </>
          )}
          {found.length === 0 ? (
            plans.length > 0 && (
              <EmptyState title={members.length ? "No matches" : "No one has a plan yet"}>
                {members.length ? "Try a different search or status." : `Use Add membership to give a ${word} their first plan.`}
              </EmptyState>
            )
          ) : (
            <>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Plan</th>
                      <th>Until</th>
                      <th>Status</th>
                      <th>
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((row) => (
                      <tr key={`${row.customerId}${row.category}`}>
                        <td className="primary">
                          {row.name}
                          <small>{row.phone}</small>
                        </td>
                        <td>{row.planName}</td>
                        <td className="nowrap">
                          {formatDate(row.until)}
                          <small className="sub">{row.status === "upcoming" ? `Starts ${formatDate(row.startsOn)}` : daysLeftText(row.daysLeft)}</small>
                        </td>
                        <td>
                          <span className={`badge ${STATUS[row.status][0]}`}>{STATUS[row.status][1]}</span>
                        </td>
                        <td className="action">
                          {plans.length > 0 && (
                            <button
                              type="button"
                              className="link plain"
                              aria-label={`Renew ${row.planName} for ${row.name}`}
                              onClick={() => {
                                setEnrolling({ key: `${row.customerId}${row.category}`, person: { _id: row.customerId, name: row.name, phone: row.phone }, planId: row.planId });
                                top.current?.scrollIntoView();
                              }}
                            >
                              Renew
                            </button>
                          )}
                          <button type="button" className="link plain" aria-label={`Plans of ${row.name}`} onClick={() => setOpen(row)}>
                            History
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {found.length > visible.length && (
                <button type="button" className="button secondary" onClick={() => setShowAll(true)}>
                  Show all {formatNumber(found.length)}
                </button>
              )}
            </>
          )}
        </section>
      ) : (
        <section className="panel">
          <header className="with-action wrap">
            <div>
              <h2>Plans</h2>
              <p>Plans are also listed under {menu.label("Products")}, where you can delete one.</p>
            </div>
            {!planForm && (
              <button type="button" className="button" onClick={() => setPlanForm({})}>
                Add plan
              </button>
            )}
          </header>
          {planForm && (
            <PlanForm
              key={planForm._id || "new"}
              plan={planForm._id ? planForm : null}
              categories={[...new Set([...plans, ...services].map((item) => item.category))]}
              onCancel={() => setPlanForm(null)}
              onSaved={(plan) => {
                setPlanForm(null);
                notify(`${plan.name} saved`);
                load();
              }}
            />
          )}
          {plans.length === 0 ? (
            !planForm && <EmptyState title="No plans yet">Add one with its fee and how long it lasts.</EmptyState>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Plan</th>
                    <th>Category</th>
                    <th>Lasts</th>
                    <th className="num">Fee</th>
                    <th>
                      <span className="sr-only">Action</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {plans.map((plan) => (
                    <tr key={plan._id}>
                      <td className="primary">{plan.name}</td>
                      <td>{plan.category}</td>
                      <td className="nowrap">{lasts(plan.duration)}</td>
                      <td className="num strong">{formatMoney(plan.price)}</td>
                      <td className="action">
                        <button type="button" className="link plain" aria-label={`Edit ${plan.name}`} onClick={() => setPlanForm(plan)}>
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {services.length > 0 && !planForm && (
            <div className="convert">
              <h3>Services you already sell</h3>
              <p>If one of these is a membership, set how long it lasts.</p>
              <ul>
                {services.map((service) => (
                  <li key={service._id}>
                    <span>
                      {service.name}, {formatMoney(service.price)}
                    </span>
                    <button type="button" className="link plain" aria-label={`Make ${service.name} a plan`} onClick={() => setPlanForm(service)}>
                      Make it a plan
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </>
  );
}
