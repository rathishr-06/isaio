import { useEffect, useState } from "react";
import { getBusinesses, openBusiness } from "../api";
import { ROLES } from "../access";
import AddBusiness from "../components/AddBusiness";
import Icon from "../components/Icon";
import { ErrorNotice, LoadingBlock } from "../components/ui";

// Shown after signing in, and whenever someone switches business.
export default function ChooseBusiness({ user, currentId, onOpened, onBack, onSignOut }) {
  const [data, setData] = useState(null);
  const [adding, setAdding] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getBusinesses()
      .then(setData)
      .catch((err) => setError(err.message));
  }, []);

  async function open(id) {
    setBusy(true);
    setError("");
    try {
      onOpened(await openBusiness(id));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  async function handleSignOut() {
    const problem = await onSignOut();
    setError(problem);
  }

  function typeTitle(name) {
    return data.types.find((type) => type.name === name)?.title;
  }

  return (
    <div className="chooser">
      <header className="chooser-bar">
        <div className="brand">
          is<span>AIO</span>
        </div>
        <div>
          <span>{user.name}</span>
          <button type="button" className="link plain" onClick={handleSignOut}>
            Sign out
          </button>
        </div>
      </header>
      <main>
        <h1>Welcome to isAIO</h1>
        <p>Choose your business to access your intelligent workspace.</p>
        {onBack && !adding && (
          <button type="button" className="link plain" onClick={onBack}>
            Back to my workspace
          </button>
        )}
        {error && <ErrorNotice message={error} />}

        {!data && !error && <LoadingBlock label="Loading your businesses" />}
        {adding && <AddBusiness type={adding} onAdded={onOpened} onBack={() => setAdding(null)} />}
        {data && !adding && (
          <>
            {data.businesses.length > 0 && (
              <section>
                <h2>Your businesses</h2>
                <ul className="business-grid">
                  {data.businesses.map((business) => (
                    <li key={business.id}>
                      <button type="button" className="business-card" disabled={busy} onClick={() => open(business.id)}>
                        <span className="type-icon">
                          <Icon name={business.type} size={26} />
                        </span>
                        <strong>{business.name}</strong>
                        <span>
                          {typeTitle(business.type)}, {ROLES[business.role].label}
                        </span>
                        <b>{business.id === currentId ? "Open now" : "Open"}</b>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {data.canAddBusiness && (
              <section>
                <h2>{data.businesses.length > 0 ? "Add another business" : "What kind of business do you run?"}</h2>
                <ul className="business-grid">
                  {data.types.map((type) => (
                    <li key={type.name}>
                      <button type="button" className="business-card" disabled={busy} onClick={() => setAdding(type)}>
                        <span className="type-icon">
                          <Icon name={type.name} size={26} />
                        </span>
                        <small>{type.group}</small>
                        <strong>{type.title}</strong>
                        <span>{type.description}</span>
                        <b>Select</b>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
        <p className="tagline">One Platform. Different Business Experiences. Smarter Decisions.</p>
      </main>
    </div>
  );
}
