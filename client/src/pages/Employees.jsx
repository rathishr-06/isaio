import { useCallback, useEffect, useRef, useState } from "react";
import { createEmployee, getEmployees, setEmployeeActive, updateEmployee } from "../api";
import { formatDay, formatMoney, formatNumber } from "../format";
import Icon from "../components/Icon";
import { EmptyState, ErrorNotice, LoadingBlock, StatCard } from "../components/ui";

const PERIODS = [
  ["month", "This month"],
  ["lastMonth", "Last month"],
  ["last30", "Last 30 days"],
  ["year", "This year"],
  ["all", "All time"],
];
const salesCount = (count) => `${formatNumber(count)} ${count === 1 ? "sale" : "sales"}`;

function EmployeeForm({ employee, departments, onSaved, onCancel }) {
  const [form, setForm] = useState({
    name: employee?.name || "",
    role: employee?.role || "",
    department: employee?.department || "",
    phone: employee?.phone || "",
    salary: employee?.salary == null ? "" : String(employee.salary),
    joinedOn: employee?.joinedOn || "",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const firstField = useRef(null);
  const field = (key) => ({ value: form[key], onChange: (event) => setForm({ ...form, [key]: event.target.value }) });

  useEffect(() => firstField.current?.focus(), []);

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const details = { ...form, salary: form.salary === "" ? null : Number(form.salary) };
    try {
      const saved = employee ? await updateEmployee(employee._id, details) : await createEmployee(details);
      onSaved(saved, Boolean(employee));
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      <label>
        Name
        <input ref={firstField} required maxLength={80} {...field("name")} />
      </label>
      <label>
        Role
        <input required maxLength={60} placeholder="Cashier" {...field("role")} />
      </label>
      <label>
        Department (optional)
        <input maxLength={60} list="department-options" {...field("department")} />
        <datalist id="department-options">
          {departments.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </label>
      <label>
        Phone (optional)
        <input type="tel" maxLength={18} {...field("phone")} />
      </label>
      <label>
        Monthly salary (₹, optional)
        <input type="number" min="0" step="0.01" {...field("salary")} />
      </label>
      <label>
        Joined on (optional)
        <input type="date" {...field("joinedOn")} />
      </label>
      <div className="form-actions">
        <button type="submit" className="button" disabled={saving}>
          {saving ? "Saving…" : employee ? "Save changes" : "Save employee"}
        </button>
        <button type="button" className="button secondary" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
      </div>
      {error && <ErrorNotice message={error} />}
    </form>
  );
}

export default function Employees({ notify }) {
  const [data, setData] = useState(null);
  const [period, setPeriod] = useState("month");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  // null: closed, {}: new employee, otherwise the one being edited
  const [editing, setEditing] = useState(null);
  const latest = useRef(0);

  const load = useCallback(() => {
    // Only the newest request may update the page, so a slow reply can't show the wrong period.
    const request = ++latest.current;
    getEmployees(period)
      .then((result) => {
        if (request !== latest.current) return;
        setData(result);
        setError("");
      })
      .catch((err) => request === latest.current && setError(err.message));
  }, [period]);

  useEffect(load, [load]);

  async function toggleActive(employee) {
    try {
      const saved = await setEmployeeActive(employee._id, !employee.active);
      if (saved.active) notify(`${employee.name} is active again`);
      else notify(`${employee.name} marked as left${saved.loginSwitchedOff ? ". Their login is switched off" : ""}`);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  if (!data) return error ? <ErrorNotice message={error} onRetry={load} /> : <LoadingBlock label="Loading employees" />;

  const { staff, unassigned, label } = data;
  const active = staff.filter((person) => person.active);
  const best = staff.find((person) => person.sales > 0);
  const query = search.trim().toLowerCase();
  const visible = staff.filter((p) => `${p.name} ${p.role} ${p.department}`.toLowerCase().includes(query));

  return (
    <>
      {error && <ErrorNotice message={error} onRetry={load} />}
      <section className="stats three" aria-label="Staff figures">
        <StatCard label="Employees" value={formatNumber(active.length)} note="Working now" />
        <StatCard
          label={`Highest sales, ${label.toLowerCase()}`}
          value={best ? best.name : "–"}
          note={best ? `${formatMoney(best.revenue)} from ${salesCount(best.sales)}` : "No sales with a staff name"}
        />
        <StatCard
          label="Sales without a staff name"
          value={formatMoney(unassigned.revenue)}
          note={`${salesCount(unassigned.sales)}, ${label.toLowerCase()}`}
        />
      </section>

      <section className="panel">
        <div className="toolbar">
          <label className="search">
            <Icon name="search" size={18} />
            <input
              type="search"
              aria-label="Search employees"
              placeholder="Search name, role or department"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <select aria-label="Sales period" value={period} onChange={(event) => setPeriod(event.target.value)}>
            {PERIODS.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
          {!editing && (
            <button type="button" className="button" onClick={() => setEditing({})}>
              Add employee
            </button>
          )}
        </div>

        {editing && (
          <EmployeeForm
            key={editing._id || "new"}
            employee={editing._id ? editing : null}
            departments={[...new Set(staff.map((p) => p.department).filter(Boolean))].sort()}
            onCancel={() => setEditing(null)}
            onSaved={(saved, wasEdit) => {
              setEditing(null);
              notify(wasEdit ? `${saved.name} updated` : `${saved.name} added`);
              load();
            }}
          />
        )}

        {visible.length === 0 ? (
          <EmptyState title={staff.length ? "No matches" : "No employees yet"}>
            {staff.length ? "Try a different search." : "Add your staff, then choose who made each sale on the Sales page."}
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Role</th>
                    <th className="num">Salary</th>
                    <th className="num">Sold</th>
                    <th className="num">Sales</th>
                    <th className="num">Average sale</th>
                    <th>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((person) => (
                    <tr key={person._id} className={person.active ? "" : "left-staff"}>
                      <td className="primary">
                        {person.name} {!person.active && <span className="badge neutral">Left</span>}
                        {(person.phone || person.joinedOn) && (
                          <small>
                            {[person.phone, person.joinedOn && `Joined ${formatDay(person.joinedOn)} ${person.joinedOn.slice(0, 4)}`]
                              .filter(Boolean)
                              .join(", ")}
                          </small>
                        )}
                      </td>
                      <td>
                        {person.role}
                        {person.department && <small className="sub">{person.department}</small>}
                      </td>
                      <td className="num">{person.salary == null ? "–" : formatMoney(person.salary)}</td>
                      <td className="num strong">{formatMoney(person.revenue)}</td>
                      <td className="num">{formatNumber(person.sales)}</td>
                      <td className="num">{person.sales ? formatMoney(person.averageSale) : "–"}</td>
                      <td className="action">
                        <button
                          type="button"
                          className="link plain"
                          aria-label={`Edit ${person.name}`}
                          onClick={() => setEditing(person)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className={`link ${person.active ? "" : "restore"}`}
                          aria-label={person.active ? `Mark ${person.name} as left` : `Make ${person.name} active again`}
                          onClick={() => toggleActive(person)}
                        >
                          {person.active ? "Mark as left" : "Make active"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="footnote">Figures count recorded sales only, not other work.</p>
          </>
        )}
      </section>
    </>
  );
}
