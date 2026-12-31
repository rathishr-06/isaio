import { useCallback, useEffect, useState } from "react";
import "./App.css";
import { getSession, signOut } from "./api";
import { isCustomer } from "./access";
import ChangePassword from "./components/ChangePassword";
import { ErrorNotice, LoadingBlock } from "./components/ui";
import ChooseBusiness from "./pages/ChooseBusiness";
import MyPage from "./pages/MyPage";
import SignIn from "./pages/SignIn";
import Workspace from "./Workspace";

// Decides what to show: sign in, choose a password, choose a business, or the app itself.
export default function App() {
  const [session, setSession] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [choosing, setChoosing] = useState(false);

  const load = useCallback(() => {
    getSession()
      .then((data) => {
        setSession(data);
        setError("");
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(load, [load]);

  // The server no longer accepts this sign-in, for example after it was switched off.
  useEffect(() => {
    const handleEnded = () => {
      setMessage("You have been signed out. Sign in to carry on.");
      load();
    };
    window.addEventListener("session-ended", handleEnded);
    return () => window.removeEventListener("session-ended", handleEnded);
  }, [load]);

  // This person no longer has access to the business that was open.
  useEffect(() => {
    window.addEventListener("business-closed", load);
    return () => window.removeEventListener("business-closed", load);
  }, [load]);

  const enter = useCallback((next) => {
    setMessage("");
    setChoosing(false);
    setSession(next);
  }, []);

  async function leave() {
    try {
      await signOut();
      const next = await getSession();
      setMessage("");
      setChoosing(false);
      setSession(next);
    } catch (err) {
      return err.message;
    }
    return "";
  }

  if (!session) {
    return (
      <div className="gate">
        <div className="gate-card">
          {error ? <ErrorNotice message={error} onRetry={load} /> : <LoadingBlock label="Opening isAIO" />}
        </div>
      </div>
    );
  }
  if (!session.user) return <SignIn {...session} message={message} onSignedIn={enter} />;
  if (session.user.mustChangePassword) {
    return (
      <div className="gate">
        <div className="gate-card">
          <h1>Welcome, {session.user.name}</h1>
          <p>Choose your own password to finish setting up your login.</p>
          <ChangePassword currentLabel="Starter password" onChanged={enter} />
          <p className="gate-switch">
            <button type="button" className="link plain" onClick={leave}>
              Sign out
            </button>
          </p>
        </div>
      </div>
    );
  }
  if (choosing || !session.business) {
    return (
      <ChooseBusiness
        user={session.user}
        currentId={session.business?.id}
        onOpened={enter}
        onBack={session.business ? () => setChoosing(false) : undefined}
        onSignOut={leave}
      />
    );
  }
  const canSwitch = session.businesses.length > 1 || session.canAddBusiness;
  const switchBusiness = canSwitch ? () => setChoosing(true) : undefined;

  if (isCustomer(session.user)) {
    return (
      <MyPage
        key={session.business.id}
        business={session.business}
        onPasswordChanged={enter}
        onSwitch={switchBusiness}
        onSignOut={leave}
      />
    );
  }
  // The key starts the workspace afresh for each business, so nothing on screen carries over.
  return (
    <Workspace
      key={session.business.id}
      user={session.user}
      business={session.business}
      onBusinessSaved={(business) => setSession({ ...session, business })}
      onSwitch={switchBusiness}
      onSignOut={leave}
    />
  );
}
