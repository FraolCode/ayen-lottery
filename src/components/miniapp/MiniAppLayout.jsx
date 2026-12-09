
import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { supabase } from "@/lib/supabase";

const navigation = [
  { to: "/", label: "Home", icon: "⌂", end: true },
  { to: "/contests", label: "Contests", icon: "✦" },
  { to: "/tickets", label: "Tickets", icon: "▤" },
  { to: "/wallet", label: "Wallet", icon: "◈" },
  { to: "/profile", label: "Profile", icon: "◯" },
];

export default function MiniAppLayout() {
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    let channel;
    let active = true;

    async function loadUnreadCount() {
      const { data: { user }, error: authError } =
        await supabase.auth.getUser();

      if (authError || !user || !active) return;

      const { count, error } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("recipient_id", user.id)
        .is("read_at", null);

      if (!error && active) {
        setUnreadCount(count || 0);
      }

      channel = supabase
        .channel(`header-notifications-${user.id}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "notifications",
            filter: `recipient_id=eq.${user.id}`,
          },
          (payload) => {
            if (payload.eventType === "INSERT") {
              setUnreadCount((current) => current + 1);
            }

            if (
              payload.eventType === "UPDATE" &&
              !payload.old.read_at &&
              payload.new.read_at
            ) {
              setUnreadCount((current) => Math.max(0, current - 1));
            }
          }
        )
        .subscribe();
    }

    loadUnreadCount();

    return () => {
      active = false;
      if (channel) supabase.removeChannel(channel);
    };
  }, []);

  return (
    <div className="miniapp-shell">
      <header className="miniapp-header">
        <NavLink to="/" className="miniapp-brand" aria-label="AYEN Lottery home">
          <span className="miniapp-brand-mark">A</span>
          <span>
            AYEN <strong>LOTTERY</strong>
          </span>
        </NavLink>

        <NavLink
          to="/notifications"
          className={({ isActive }) =>
            `icon-button notification-bell${isActive ? " active" : ""}`
          }
          aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
        >
          <span aria-hidden="true">🔔</span>

          {unreadCount > 0 && (
            <span className="notification-badge">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </NavLink>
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
