
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";

export default function TelegramAuthBootstrap({ children }) {
  const started = useRef(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function authenticate() {
    setLoading(true);
    setError("");

    try {
      // Reuse an existing Supabase session whenever possible.
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError) throw sessionError;

      if (session) {
        setLoading(false);
        return;
      }

      const telegram = window.Telegram?.WebApp;

      if (!telegram?.initData) {
        setLoading(false);
        return;
      }

      telegram.ready();
      telegram.expand();

      const response = await fetch("/api/telegram/auth", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          initData: telegram.initData,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Telegram authentication failed."
        );
      }

      const { error: setSessionError } =
        await supabase.auth.setSession({
          access_token: result.session.access_token,
          refresh_token: result.session.refresh_token,
        });

      if (setSessionError) throw setSessionError;
    } catch (err) {
      console.error("AYEN authentication:", err);
      setError(
        err.message || "Could not connect your Telegram account."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (started.current) return;

    started.current = true;
    authenticate();
  }, []);

  if (loading) {
    return (
      <div className="mini-empty-state" style={{ margin: "40px 20px" }}>
        <h3>Connecting to AYEN...</h3>
        <p>Securely verifying your Telegram account.</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mini-empty-state" style={{ margin: "40px 20px" }}>
        <h3>Authentication failed</h3>
        <p>{error}</p>
        <button type="button" onClick={authenticate}>
          Try again
        </button>
      </div>
    );
  }

  return children;
}
