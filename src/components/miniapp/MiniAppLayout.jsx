import { useEffect, useState } from "react";
import { NavLink, Outlet, Link } from "react-router-dom";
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
  const [balanceMinor, setBalanceMinor] = useState(null);
  const [balanceCurrency, setBalanceCurrency] = useState("ETB");
  const [balanceVisible, setBalanceVisible] = useState(true);

  useEffect(() => {
    let channel;
    let active = true;

    async function loadHeaderData() {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user || !active) return;

      // Load authenticated user's wallet balance
      const { data: wallet, error: walletError } = await supabase
        .from("wallets")
        .select("balance_minor, currency")
        .eq("profile_id", user.id)
        .maybeSingle();

      if (!walletError && active) {
        setBalanceMinor(wallet?.balance_minor ?? 0);
        setBalanceCurrency(wallet?.currency || "ETB");
      }

      if (walletError) {
        console.error("Failed to load wallet balance:", walletError);
      }

      // Load unread notifications
      const { count, error } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("recipient_id", user.id)
        .is("read_at", null);

      if (!error && active) {
        setUnreadCount(count || 0);
      }

      // Subscribe to notification changes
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

    loadHeaderData();

    return () => {
      active = false;

      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, []);

  // Convert minor units into ETB
  const formattedBalance =
    balanceMinor === null
      ? "..."
      : (Number(balanceMinor) / 100).toLocaleString("en-US", {
          maximumFractionDigits: 2,
        });

  return (
    <div className="miniapp-shell">
      {/* Sticky Header */}
      <header className="miniapp-header">
        {/* Branding */}
        <NavLink
          to="/"
          className="miniapp-brand"
          aria-label="AYEN Lottery home"
        >
          <span className="miniapp-brand-mark">A</span>
          <span className="miniapp-brand-text">AYEN LOTTERY</span>
        </NavLink>

        {/* Header Actions */}
        <div className="miniapp-header-actions">
          {/* Wallet Balance */}
          <div className="header-wallet-pill">
            <span className="header-wallet-balance">
              {balanceCurrency} {balanceVisible ? formattedBalance : "••••"}
            </span>

            <button
              type="button"
              className="header-balance-toggle"
              onClick={() => setBalanceVisible((visible) => !visible)}
              aria-label={
                balanceVisible ? "Hide wallet balance" : "Show wallet balance"
              }
              title={balanceVisible ? "Hide balance" : "Show balance"}
            >
              {balanceVisible ? "◉" : "◎"}
            </button>
          </div>

          {/* Deposit Button */}
          <Link to="/wallet" className="header-deposit-button">
            Deposit
          </Link>

          {/* Notifications */}
          <NavLink
            to="/notifications"
            className={({ isActive }) =>
              `icon-button notification-bell${isActive ? " active" : ""}`
            }
            aria-label={`Notifications${
              unreadCount ? `, ${unreadCount} unread` : ""
            }`}
          >
            <span aria-hidden="true">🔔</span>

            {unreadCount > 0 && (
              <span className="notification-badge">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </NavLink>
        </div>
      </header>

      {/* Winners Marquee */}
      <div className="winners-marquee" aria-label="AYEN Lottery updates">
        <div className="marquee-track">
          <div className="marquee-content">
            <span>
              🏆 <strong>Abebe T.</strong> just won{" "}
              <strong className="marquee-prize">50,000 ETB</strong>!
            </span>
            <i>•</i>
            <span>
              🏆 <strong>Sara M.</strong> just won a{" "}
              <strong className="marquee-prize">Toyota Corolla</strong>!
            </span>
            <i>•</i>
            <span>
              🏆 <strong>Dawit K.</strong> just bought{" "}
              <strong className="marquee-prize">5 lucky numbers</strong>!
            </span>
            <i>•</i>
            <span>
              🏆 <strong>AYEN Lottery</strong> is{" "}
              <strong className="marquee-prize">100% provably fair</strong>!
            </span>
            <i>•</i>
          </div>

          <div className="marquee-content" aria-hidden="true">
            <span>
              🏆 <strong>Abebe T.</strong> just won{" "}
              <strong className="marquee-prize">50,000 ETB</strong>!
            </span>
            <i>•</i>
            <span>
              🏆 <strong>Sara M.</strong> just won a{" "}
              <strong className="marquee-prize">Toyota Corolla</strong>!
            </span>
            <i>•</i>
            <span>
              🏆 <strong>Dawit K.</strong> just bought{" "}
              <strong className="marquee-prize">5 lucky numbers</strong>!
            </span>
            <i>•</i>
            <span>
              🏆 <strong>AYEN Lottery</strong> is{" "}
              <strong className="marquee-prize">100% provably fair</strong>!
            </span>
            <i>•</i>
          </div>
        </div>
      </div>

      {/* Page Content */}
      <main className="miniapp-main">
        <Outlet />
      </main>

      {/* --- NEW FOOTER START --- */}
      <footer
        style={{
          textAlign: "center",
          padding: "40px 20px 20px 20px",
          backgroundColor: "#1A211C" /* Changed to Card Surface Color */,
          borderTop:
            "1px solid rgba(184, 237, 98, 0.1)" /* Subtle green line */,
          borderRadius: "16px 16px 0 0" /* Optional: rounds the top corners */,
          marginTop: "40px",
        }}
      >
        {/* Logo */}
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            gap: "8px",
            marginBottom: "16px",
          }}
        >
          <div
            style={{
              width: "24px",
              height: "24px",
              borderRadius: "6px",
              backgroundColor: "#B8ED62",
              color: "#000",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: "bold",
              fontSize: "14px",
            }}
          >
            A
          </div>
          <span
            style={{
              color: "#fff",
              fontWeight: "bold",
              fontSize: "14px",
              letterSpacing: "1px",
            }}
          >
            AYEN LOTTERY
          </span>
        </div>

        {/* Links */}
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            gap: "16px",
            marginBottom: "16px",
            fontSize: "12px",
            color: "#7A8479",
          }}
        >
          <a href="/terms" style={{ color: "inherit", textDecoration: "none" }}>
            Terms
          </a>
          <span>•</span>
          <a
            href="/privacy"
            style={{ color: "inherit", textDecoration: "none" }}
          >
            Privacy
          </a>
          <span>•</span>
          <a
            href="/support"
            style={{ color: "inherit", textDecoration: "none" }}
          >
            Support
          </a>
        </div>

        {/* Copyright & Responsible Gaming */}
        <p style={{ fontSize: "10px", color: "#7A8479", margin: 0 }}>
          © 2026 AYEN Lottery. All rights reserved.
        </p>
        <p
          style={{
            fontSize: "10px",
            color: "#7A8479",
            marginTop: "8px",
            opacity: 0.7,
          }}
        >
          Play Responsibly. Must be 18+ to play.
        </p>
      </footer>
      {/* --- NEW FOOTER END --- */}

      {/* Bottom Navigation */}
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
