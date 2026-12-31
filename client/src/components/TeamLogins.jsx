import { useCallback, useEffect, useState } from "react";
import { getEmployees, getLogins, resetLogin, updateLogin } from "../api";
import { ROLES } from "../access";
import { useMenu } from "../navigation";
import AddLogin from "./AddLogin";
import LoginRow from "./LoginRow";
import StarterPassword from "./StarterPassword";
import { ErrorNotice, LoadingBlock } from "./ui";

// Lets the owner give managers and staff their own logins. Shown on the settings page.
export default function TeamLogins({ notify }) {
  const hasEmployees = useMenu().has("Employees");
  const [logins, setLogins] = useState(null); // null while loading
  const [employees, setEmployees] = useState([]);
  const [adding, setAdding] = useState(false);
  const [starter, setStarter] = useState(null); // the new password, shown once
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    Promise.all([getLogins(), hasEmployees ? getEmployees() : { staff: [] }])
      .then(([savedLogins, { staff }]) => {
        setLogins(savedLogins);
        setEmployees(staff);
        setError("");
      })
      .catch((err) => setError(err.message));
  }, [hasEmployees]);

  useEffect(load, [load]);

  // Runs one change, then loads the list again.
  async function save(action) {
    setBusy(true);
    setError("");
    try {
      await action();
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function changeRole(person, role) {
    save(async () => {
      await updateLogin(person._id, { role });
      notify(`${person.name} now has ${ROLES[role].label.toLowerCase()} access`);
    });
  }

  function giveNewPassword(person) {
    save(async () => setStarter(await resetLogin(person._id)));
  }

  function switchLogin(person) {
    save(async () => {
      await updateLogin(person._id, { active: !person.active });
      notify(`Login for ${person.name} switched ${person.active ? "off" : "on"}`);
    });
  }

  function handleAdded(person) {
    setAdding(false);
    if (person.starterPassword) {
      setStarter(person);
    } else {
      // Someone who already signs in to another of your businesses keeps their password.
      notify(`${person.name} can now open this business with their usual password`);
    }
    load();
  }

  function startAdding() {
    setStarter(null);
    setAdding(true);
  }

  const withoutLogin = employees.filter(
    (employee) => employee.active && !logins.some((login) => login.employee === employee._id),
  );

  return (
    <section className="panel">
      <header className="with-action wrap">
        <div>
          <h2>Who can sign in</h2>
          <p>Give each person their own login, with only the access they need.</p>
        </div>
        {logins && !adding && (
          <button type="button" className="button" onClick={startAdding}>
            Add login
          </button>
        )}
      </header>

      {error && <ErrorNotice message={error} onRetry={load} />}
      {starter && <StarterPassword key={starter.starterPassword} person={starter} onDone={() => setStarter(null)} />}
      {adding && <AddLogin employees={withoutLogin} onCancel={() => setAdding(false)} onAdded={handleAdded} />}

      {!logins && !error && <LoadingBlock label="Loading logins" />}
      {logins && (
        <ul className="logins">
          {logins.map((person) => (
            <LoginRow
              key={person._id}
              person={person}
              busy={busy}
              onChangeRole={(role) => changeRole(person, role)}
              onNewPassword={() => giveNewPassword(person)}
              onSwitch={() => switchLogin(person)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
