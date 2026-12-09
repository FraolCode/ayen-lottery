
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export default function ProfilePage() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadProfile() {
      setLoading(true);
      setError("");

      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (cancelled) return;

      if (authError) {
        setError(authError.message);
        setLoading(false);
        return;
      }

      if (!user) {
        setSignedIn(false);
        setProfile(null);
        setLoading(false);
        return;
      }

      setSignedIn(true);

      const { data, error: profileError } = await supabase
        .from("profiles")
        .select(
          "id, telegram_id, telegram_username, first_name, last_name, photo_url, phone, status, created_at"
        )
        .eq("id", user.id)
        .maybeSingle();

      if (cancelled) return;

      if (profileError) {
        setError(profileError.message);
        setLoading(false);
        return;
      }

      setProfile(data);
      setLoading(false);
    }

    loadProfile();

    return () => {
      cancelled = true;
    };
  }, []);

  const fullName = profile
    ? [profile.first_name, profile.last_name].filter(Boolean).join(" ")
    : "";

  const displayName = fullName || profile?.telegram_username || "AYEN Player";
  const initial = displayName.charAt(0).toUpperCase() || "A";

  const joinedDate = profile?.created_at
    ? new Date(profile.created_at).toLocaleDateString("en-ET", {
        month: "long",
        year: "numeric",
        timeZone: "Africa/Addis_Ababa",
      })
    : "Not available";

  return (
    <div className="mini-page profile-page">
      <div className="mini-page-heading">
        <div>
          <span className="mini-eyebrow">ACCOUNT</span>
          <h1>My Profile</h1>
          <p>Manage your account information.</p>
        </div>
        <div className="mini-heading-icon">👤</div>
      </div>

      {loading && (
        <p className="muted">Loading your profile...</p>
      )}

      {!loading && error && (
        <div className="mini-empty-state">
          <span>⚠️</span>
          <h3>Could not load profile</h3>
          <p>{error}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
          >
            Try again
          </button>
        </div>
      )}

      {!loading && !error && !signedIn && (
        <>
          <div className="mini-profile-card">
            <div className="mini-profile-avatar">A</div>
            <div>
              <h2>AYEN Player</h2>
              <span>Telegram account not connected</span>
            </div>
            <span className="mini-profile-badge">DEMO</span>
          </div>

          <div className="mini-empty-state">
            <span>✈️</span>
            <h3>Connect your Telegram account</h3>
            <p>
              Your Telegram profile information and account settings
              will appear here after you sign in.
            </p>
          </div>
        </>
      )}

      {!loading && !error && signedIn && (
        <>
          <div className="mini-profile-card">
            {profile?.photo_url ? (
              <img
                src={profile.photo_url}
                alt="Profile"
                className="mini-profile-avatar"
              />
            ) : (
              <div className="mini-profile-avatar">{initial}</div>
            )}

            <div>
              <h2>{displayName}</h2>
              <span>
                {profile?.telegram_username
                  ? `@${profile.telegram_username}`
                  : "Telegram profile"}
              </span>
            </div>

            <span className="mini-profile-badge">
              {profile?.status || "ACTIVE"}
            </span>
          </div>

          <div className="mini-profile-section">
            <h3>Account information</h3>

            <div className="mini-profile-item">
              <span>👤</span>
              <div>
                <small>Full name</small>
                <strong>{fullName || "Not provided"}</strong>
              </div>
            </div>

            <div className="mini-profile-item">
              <span>✈️</span>
              <div>
                <small>Telegram username</small>
                <strong>
                  {profile?.telegram_username
                    ? `@${profile.telegram_username}`
                    : "Not connected"}
                </strong>
              </div>
            </div>

            <div className="mini-profile-item">
              <span>🆔</span>
              <div>
                <small>Telegram ID</small>
                <strong>{profile?.telegram_id || "Not connected"}</strong>
              </div>
            </div>

            <div className="mini-profile-item">
              <span>📞</span>
              <div>
                <small>Phone number</small>
                <strong>{profile?.phone || "Not provided"}</strong>
              </div>
            </div>

            <div className="mini-profile-item">
              <span>📅</span>
              <div>
                <small>Member since</small>
                <strong>{joinedDate}</strong>
              </div>
            </div>
          </div>
        </>
      )}

      <div className="mini-profile-section">
        <h3>Settings</h3>

        <button className="mini-profile-setting" disabled>
          <span>🔔</span>
          Notifications
          <span className="mini-setting-arrow">›</span>
        </button>

        <button className="mini-profile-setting" disabled>
          <span>🔒</span>
          Privacy and security
          <span className="mini-setting-arrow">›</span>
        </button>

        <button className="mini-profile-setting" disabled>
          <span>❓</span>
          Help and support
          <span className="mini-setting-arrow">›</span>
        </button>
      </div>

      <div className="mini-profile-footer">
        <strong>AYEN LOTTERY</strong>
        <span>Discover your luck.</span>
        <small>Version 1.0.0</small>
      </div>
    </div>
  );
}
