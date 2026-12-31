import { ROLES } from "../access";
import Icon from "./Icon";

export default function Sidebar({ activePage, onNavigate, open, status, business, user, menu, onSwitch, onSignOut }) {
  return (
    <aside className={`sidebar ${open ? "open" : ""}`} id="sidebar">
      <div className="brand">
        is<span>AIO</span>
        {business && <small>{business.name}</small>}
      </div>

      {onSwitch && (
        <button type="button" className="switch-business" onClick={onSwitch}>
          Switch business
        </button>
      )}

      <nav aria-label="Main">
        {menu.groups.map((group) => (
          <div className="nav-group" key={group.title}>
            <p>{group.title}</p>
            {group.pages.map((item) => (
              <button
                key={item}
                type="button"
                className={activePage === item ? "active" : ""}
                aria-current={activePage === item ? "page" : undefined}
                onClick={() => onNavigate(item)}
              >
                <Icon name={item} />
                {menu.label(item)}
              </button>
            ))}
          </div>
        ))}
      </nav>

      {menu.planned.length > 0 && (
        <details className="nav-planned">
          <summary>Planned ({menu.planned.length})</summary>
          <ul>
            {menu.planned.map((label) => (
              <li key={label}>{label}</li>
            ))}
          </ul>
        </details>
      )}

      <div className="account">
        <div>
          <strong>{user.name}</strong>
          <span>{ROLES[user.role].label}</span>
        </div>
        <button type="button" onClick={onSignOut}>
          Sign out
        </button>
      </div>

      <div className={`connection ${status}`} role="status">
        <i />
        {{ checking: "Checking server", online: "Server connected", offline: "Server offline" }[status]}
      </div>
    </aside>
  );
}
