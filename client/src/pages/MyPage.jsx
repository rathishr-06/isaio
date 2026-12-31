import { useCallback, useEffect, useState } from "react";
import { getMyPage } from "../api";
import ChangePassword from "../components/ChangePassword";
import MyAppointments from "../components/MyAppointments";
import MyBills from "../components/MyBills";
import MyPlans from "../components/MyPlans";
import { ErrorNotice, LoadingBlock } from "../components/ui";

// The only page a customer sees after signing in.
export default function MyPage({ business, onPasswordChanged, onSwitch, onSignOut }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);

  const load = useCallback(() => {
    return getMyPage()
      .then((result) => {
        setData(result);
        setError("");
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Hides the message after a few seconds.
  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => setMessage(""), 4000);
    return () => clearTimeout(timer);
  }, [message]);

  async function handleSignOut() {
    const problem = await onSignOut();
    if (problem) setError(problem);
  }

  return (
    <div className="chooser">
      <header className="chooser-bar">
        <div className="brand">{business.name}</div>
        <div>
          {onSwitch && (
            <button type="button" className="link plain" onClick={onSwitch}>
              Switch
            </button>
          )}
          <button type="button" className="link plain" onClick={() => setChangingPassword(!changingPassword)}>
            Password
          </button>
          <button type="button" className="link plain" onClick={handleSignOut}>
            Sign out
          </button>
        </div>
      </header>

      <main className="my-page">
        {error && <ErrorNotice message={error} onRetry={load} />}
        {!data && !error && <LoadingBlock label="Loading your page" />}

        {changingPassword && (
          <section className="panel">
            <header>
              <h2>Change your password</h2>
            </header>
            <ChangePassword
              onChanged={(session) => {
                setChangingPassword(false);
                setMessage("Password changed");
                onPasswordChanged(session);
              }}
            />
          </section>
        )}

        {data && (
          <>
            <h1>Hello, {data.name}</h1>
            <p>{[data.phone, data.email].filter(Boolean).join(", ")}</p>
            {data.appointments && (
              <MyAppointments
                appointments={data.appointments}
                today={data.today}
                notify={setMessage}
                onChanged={load}
              />
            )}
            {data.plans && <MyPlans plans={data.plans} />}
            <MyBills bills={data.bills} />
          </>
        )}
      </main>
      <div className="toast-region" role="status">
        {message && <div className="toast">{message}</div>}
      </div>
    </div>
  );
}
