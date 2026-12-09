
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

function formatDate(date) {
  if (!date) return "";

  return new Date(date).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function getNotificationIcon(type) {
  const icons = {
    PURCHASE: "🎟️",
    DEPOSIT: "💰",
    WITHDRAWAL: "💸",
    RESULT: "🏆",
    PRIZE: "🎉",
    GENERAL: "🔔",
  };

  return icons[type] || "🔔";
}

export default function NotificationsPage() {
  const [userId, setUserId] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updating, setUpdating] = useState(false);

  const loadNotifications = useCallback(async (id) => {
    const { data, error: fetchError } = await supabase
      .from("notifications")
      .select("id, type, title, message, data, read_at, created_at")
      .eq("recipient_id", id)
      .order("created_at", { ascending: false })
      .limit(100);

    if (fetchError) {
      setError(fetchError.message);
      return;
    }

    setNotifications(data || []);
    setError("");
  }, []);

  useEffect(() => {
    let active = true;

    async function initialize() {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (!active) return;

      if (authError || !user) {
        setError("Please open AYEN Lottery through Telegram and sign in.");
        setLoading(false);
        return;
      }

      setUserId(user.id);
    }

    initialize();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!userId) return;

    let active = true;

    async function initializeNotifications() {
      await loadNotifications(userId);

      if (active) setLoading(false);
    }

    initializeNotifications();

    const channel = supabase
      .channel(`notifications-page-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `recipient_id=eq.${userId}`,
        },
        () => {
          if (active) loadNotifications(userId);
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [userId, loadNotifications]);

  const unreadCount = notifications.filter(
    (item) => !item.read_at
  ).length;

  async function markAsRead(notificationId) {
    if (!userId) return;

    const readAt = new Date().toISOString();

    const { error: updateError } = await supabase
      .from("notifications")
      .update({ read_at: readAt })
      .eq("id", notificationId)
      .eq("recipient_id", userId)
      .is("read_at", null);

    if (updateError) {
      setError(updateError.message);
      return;
    }

    setNotifications((current) =>
      current.map((item) =>
        item.id === notificationId
          ? { ...item, read_at: readAt }
          : item
      )
    );
  }

  async function markAllAsRead() {
    if (!userId || unreadCount === 0 || updating) return;

    setUpdating(true);
    setError("");

    const readAt = new Date().toISOString();

    const { error: updateError } = await supabase
      .from("notifications")
      .update({ read_at: readAt })
      .eq("recipient_id", userId)
      .is("read_at", null);

    if (updateError) {
      setError(updateError.message);
    } else {
      setNotifications((current) =>
        current.map((item) =>
          item.read_at ? item : { ...item, read_at: readAt }
        )
      );
    }

    setUpdating(false);
  }

  return (
    <div className="mini-page notifications-page">
      <div className="notifications-heading">
        <div>
          <span className="mini-section-eyebrow">STAY UPDATED</span>
          <h1>Notifications</h1>
          <p>
            Your latest AYEN Lottery updates.
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            className="notifications-read-all"
            onClick={markAllAsRead}
            disabled={updating}
          >
            {updating ? "Please wait..." : "Mark all read"}
          </button>
        )}
      </div>

      {error && (
        <div className="notifications-error">
          {error}
        </div>
      )}

      {loading ? (
        <div className="notifications-loading">
          Loading notifications...
        </div>
      ) : notifications.length === 0 ? (
        <div className="notifications-empty">
          <div className="notifications-empty-icon">🔔</div>
          <h3>You're all caught up</h3>
          <p>
            When something happens with your tickets, wallet, or contests,
            you'll see it here.
          </p>
        </div>
      ) : (
        <div className="notifications-list">
          {notifications.map((item) => (
            <article
              key={item.id}
              className={`notification-card${item.read_at ? " is-read" : " is-unread"}`}
            >
              <div className="notification-card-icon">
                {getNotificationIcon(item.type)}
              </div>

              <div className="notification-card-content">
                <div className="notification-card-top">
                  <h3>{item.title}</h3>
                  {!item.read_at && (
                    <span className="notification-unread-dot" />
                  )}
                </div>

                <p>{item.message}</p>

                <span className="notification-date">
                  {formatDate(item.created_at)}
                </span>

                {!item.read_at && (
                  <button
                    type="button"
                    className="notification-mark-read"
                    onClick={() => markAsRead(item.id)}
                  >
                    Mark as read
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
