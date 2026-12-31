import { ROLES } from "../access";
import { formatDateTime } from "../format";

// One person in the list of logins. The owner's own login can't be changed here.
export default function LoginRow({ person, busy, onChangeRole, onNewPassword, onSwitch }) {
  const onOrOff = person.active ? "off" : "on";
  const lastSignIn = person.lastSignInAt ? `last signed in ${formatDateTime(person.lastSignInAt)}` : "not signed in yet";

  return (
    <li>
      <div>
        <strong>
          {person.name} {!person.active && <span className="badge neutral">Switched off</span>}
        </strong>
        <span>
          {person.login}, {lastSignIn}
        </span>
      </div>
      {person.role === "owner" ? (
        <span className="badge service">Owner</span>
      ) : (
        <div className="login-controls">
          <select
            aria-label={`Access for ${person.name}`}
            disabled={busy}
            value={person.role}
            onChange={(event) => onChangeRole(event.target.value)}
          >
            <option value="staff">{ROLES.staff.label}</option>
            <option value="manager">{ROLES.manager.label}</option>
          </select>
          <button
            type="button"
            className="link plain"
            disabled={busy}
            aria-label={`Give ${person.name} a new password`}
            onClick={onNewPassword}
          >
            New password
          </button>
          <button
            type="button"
            className={person.active ? "link" : "link restore"}
            disabled={busy}
            aria-label={`Switch ${onOrOff} the login for ${person.name}`}
            onClick={onSwitch}
          >
            Switch {onOrOff}
          </button>
        </div>
      )}
    </li>
  );
}
