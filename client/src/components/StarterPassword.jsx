import { useState } from "react";

// Shows a new login once, so the owner can pass it on.
export default function StarterPassword({ person, onDone }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(`Sign in with: ${person.login}\nStarter password: ${person.starterPassword}`);
      setCopied(true);
    } catch {
      setCopied(false); // the browser refused, so they copy it by hand
    }
  }

  return (
    <div className="starter" role="status">
      <h3>Give this to {person.name}</h3>
      <dl>
        <dt>Signs in with</dt>
        <dd>{person.login}</dd>
        <dt>Starter password</dt>
        <dd>
          <code>{person.starterPassword}</code>
        </dd>
      </dl>
      <p>It is shown only this once. They choose their own password when they first sign in.</p>
      <div className="form-actions">
        <button type="button" className="button" onClick={handleCopy}>
          {copied ? "Copied" : "Copy both"}
        </button>
        <button type="button" className="button secondary" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
}
