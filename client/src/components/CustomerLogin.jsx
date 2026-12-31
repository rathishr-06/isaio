import { useEffect, useState } from "react";
import { addCustomerLogin, getCustomerLogin, resetCustomerLogin, switchCustomerLogin } from "../api";
import { formatDateTime } from "../format";
import StarterPassword from "./StarterPassword";
import { ErrorNotice, LoadingBlock } from "./ui";

// Lets the owner give one customer a login. Shown on the customer's page.
export default function CustomerLogin({ customer, word, notify }) {
  const [login, setLogin] = useState(undefined); // undefined: loading, null: no login yet
  const [signInId, setSignInId] = useState(customer.phone || customer.email);
  const [starter, setStarter] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getCustomerLogin(customer._id)
      .then(setLogin)
      .catch((err) => setError(err.message));
  }, [customer._id]);

  // Runs one change and shows the login as the server returned it.
  async function save(action) {
    setSaving(true);
    setError("");
    try {
      const result = await action();
      setLogin(result);
      return result;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleAdd(event) {
    event.preventDefault();
    const added = await save(() => addCustomerLogin(customer._id, signInId));
    if (!added) return;
    if (added.starterPassword) {
      setStarter(added);
    } else {
      notify(`${added.name} can now sign in here with their usual password`);
    }
  }

  async function handleReset() {
    const result = await save(() => resetCustomerLogin(customer._id));
    if (result) setStarter(result);
  }

  async function handleSwitch() {
    const result = await save(() => switchCustomerLogin(customer._id, !login.active));
    if (result) notify(`Login switched ${result.active ? "on" : "off"}`);
  }

  return (
    <section className="panel spaced-row">
      <header>
        <h2>Login</h2>
        <p>With a login, this {word} sees only their own records.</p>
      </header>
      {error && <ErrorNotice message={error} />}
      {starter && <StarterPassword person={starter} onDone={() => setStarter(null)} />}
      {login === undefined && !error && <LoadingBlock label="Loading the login" />}

      {login === null && (
        <form className="table-form" onSubmit={handleAdd}>
          <label>
            Mobile number or email to sign in with
            <input
              required
              maxLength={120}
              autoComplete="off"
              value={signInId}
              onChange={(event) => setSignInId(event.target.value)}
            />
          </label>
          <button type="submit" className="button" disabled={saving}>
            {saving ? "Adding…" : "Add login"}
          </button>
        </form>
      )}

      {login && (
        <ul className="logins">
          <li>
            <div>
              <strong>
                {login.login} {!login.active && <span className="badge neutral">Switched off</span>}
              </strong>
              <span>
                {login.lastSignInAt ? `Last signed in ${formatDateTime(login.lastSignInAt)}` : "Not signed in yet"}
              </span>
            </div>
            <div className="login-controls">
              <button type="button" className="link plain" disabled={saving} onClick={handleReset}>
                New password
              </button>
              <button
                type="button"
                className={login.active ? "link" : "link restore"}
                disabled={saving}
                onClick={handleSwitch}
              >
                Switch {login.active ? "off" : "on"}
              </button>
            </div>
          </li>
        </ul>
      )}
    </section>
  );
}
