
import { NavLink, Outlet } from "react-router-dom";

const navigation = [
  { to: "/", label: "Home", icon: "⌂", end: true },
  { to: "/contests", label: "Contests", icon: "✦" },
  { to: "/tickets", label: "Tickets", icon: "▤" },
  { to: "/wallet", label: "Wallet", icon: "◈" },
  { to: "/profile", label: "Profile", icon: "○" },
];

export default function MiniAppLayout() {
  return (
    <div className="miniapp-shell">
      <header className="miniapp-header">
        <NavLink to="/" className="miniapp-brand" aria-label="AYEN Lottery home">
          <span className="miniapp-brand-mark">A</span>
          <span>
            AYEN <strong>LOTTERY</strong>
          </span>
        </NavLink>

        <button
          className="icon-button"
          type="button"
          aria-label="Notifications"
          disabled
        >
          ♧
        </button>
      </header>

      <main className="miniapp-main">
        <Outlet />
      </main>

      <nav className="bottom-nav" aria-label="Main navigation">
        {navigation.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `bottom-nav-item${isActive ? " active" : ""}`
            }
          >
            <span className="bottom-nav-icon" aria-hidden="true">
              {item.icon}
            </span>
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
