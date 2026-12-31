import { useState } from "react";
import { signIn, signUp } from "../api";
import PasswordField from "../components/PasswordField";
import { ErrorNotice } from "../components/ui";

export default function SignIn({ firstTime, message, onSignedIn }) {
  const [creating, setCreating] = useState(firstTime);
  const [name, setName] = useState("");
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const session = creating ? await signUp({ name, login, password }) : await signIn(login, password);
      onSignedIn(session);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  function switchMode() {
    setCreating(!creating);
    setError("");
  }

  let buttonText = creating ? "Create account" : "Sign in";
  if (busy) buttonText = "One moment…";

  return (
    <div className="gate">
      <div className="gate-card">
        <div className="brand">
          is<span>AIO</span>
        </div>
        <h1>{creating ? "Create your account" : "Sign in"}</h1>
        {creating && (
          <p>
            {firstTime
              ? "You choose your business next. Everything already saved in the app moves into the first one you add."
              : "You choose your business next."}
          </p>
        )}
        {message && !error && <div className="notice info">{message}</div>}

        <form key={creating ? "create" : "enter"} className="stacked-form" onSubmit={handleSubmit}>
          {creating && (
            <label>
              Your name
              <input required maxLength={80} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} />
            </label>
          )}
          <label>
            Email or mobile number
            <input
              required
              maxLength={120}
              autoComplete="username"
              autoCapitalize="none"
              value={login}
              onChange={(event) => setLogin(event.target.value)}
            />
          </label>
          <PasswordField
            label="Password"
            hint={creating ? "8 characters or more" : undefined}
            isNew={creating}
            value={password}
            onChange={setPassword}
          />
          {error && <ErrorNotice message={error} />}
          <button type="submit" className="button wide" disabled={busy}>
            {buttonText}
          </button>
        </form>

        {!creating && (
          <details>
            <summary>Forgot your password?</summary>
            <p>
              Customers, staff and managers: ask the business owner for a new password. Owners: see “Forgotten owner
              password” in the server's README.
            </p>
          </details>
        )}
        {!firstTime && (
          <p className="gate-switch">
            {creating ? "Already have a login?" : "New here?"}{" "}
            <button type="button" className="link plain" onClick={switchMode}>
              {creating ? "Sign in" : "Create an account"}
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
