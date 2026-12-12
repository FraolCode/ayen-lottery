import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export default function ProfilePage() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [signedIn, setSignedIn] = useState(false);

  const [form, setForm] = useState({
    first_name: "",
    last_name: "",
    phone: "",
  });

  async function loadProfile() {
    setLoading(true);
    setError("");

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;

      if (!user) {
        setSignedIn(false);
        setProfile(null);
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

      if (profileError) throw profileError;

      if (!data) {
        throw new Error("Your profile could not be found.");
      }

      setProfile(data);

      setForm({
        first_name: data.first_name || "",
        last_name: data.last_name || "",
        phone: data.phone || "",
      });
    } catch (err) {
      setError(err.message || "Could not load your profile.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProfile();
  }, []);

  function handleChange(event) {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  }

  function cancelEditing() {
    setForm({
      first_name: profile?.first_name || "",
      last_name: profile?.last_name || "",
      phone: profile?.phone || "",
    });

    setEditing(false);
    setError("");
    setSuccess("");
  }

  async function saveProfile(event) {
    event.preventDefault();

    if (saving || !profile) return;

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;
      if (!user || user.id !== profile.id) {
        throw new Error("Your session has expired. Please reopen AYEN.");
      }

      const updates = {
        first_name: form.first_name.trim() || null,
        last_name: form.last_name.trim() || null,
        phone: form.phone.trim() || null,
      };

      const { data, error: updateError } = await supabase
        .from("profiles")
        .update(updates)
        .eq("id", user.id)
        .select(
          "id, telegram_id, telegram_username, first_name, last_name, photo_url, phone, status, created_at"
        )
        .single();

      if (updateError) throw updateError;

      setProfile(data);

      setForm({
        first_name: data.first_name || "",
        last_name: data.last_name || "",
        phone: data.phone || "",
      });

      setEditing(false);
      setSuccess("Your profile has been updated successfully.");
    } catch (err) {
      setError(err.message || "Could not save your profile.");
    } finally {
      setSaving(false);
    }
  }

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

      {loading && <p className="muted">Loading your profile...</p>}

      {!loading && error && !profile && (
        <div className="mini-empty-state">
          <span>⚠️</span>
          <h3>Could not load profile</h3>
          <p>{error}</p>
          <button type="button" onClick={loadProfile}>
            Try again
          </button>
        </div>
      )}

      {!loading && !signedIn && !error && (
        <div className="mini-empty-state">
          <span>✈️</span>
          <h3>Connect your Telegram account</h3>
          <p>Open AYEN LOTTERY through Telegram to view your profile.</p>
        </div>
      )}

      {/* Profile loading skeleton */}
      {loading && (
        <div className="mini-profile-loading" aria-label="Loading profile">
          {/* Profile header skeleton */}
          <div className="mini-profile-card profile-skeleton-card">
            <div className="profile-skeleton-avatar skeleton-shimmer" />

            <div className="profile-skeleton-heading">
              <div className="profile-skeleton-line skeleton-shimmer profile-skeleton-name" />
              <div className="profile-skeleton-line skeleton-shimmer profile-skeleton-username" />
            </div>

            <div className="profile-skeleton-badge skeleton-shimmer" />
          </div>

          {/* Account information skeleton */}
          <div className="mini-profile-section profile-skeleton-section">
            <div className="profile-skeleton-section-heading">
              <div className="profile-skeleton-line skeleton-shimmer profile-skeleton-title" />
              <div className="profile-skeleton-edit skeleton-shimmer" />
            </div>

            {[
              "Full name",
              "Telegram username",
              "Telegram ID",
              "Phone number",
              "Member since",
            ].map((item) => (
              <div
                className="mini-profile-item profile-skeleton-item"
                key={item}
              >
                <div className="profile-skeleton-item-icon skeleton-shimmer" />

                <div className="profile-skeleton-item-content">
                  <div className="profile-skeleton-line skeleton-shimmer profile-skeleton-label" />
                  <div className="profile-skeleton-line skeleton-shimmer profile-skeleton-value" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Actual profile */}
      {!loading && signedIn && profile && (
        <>
          <div className="mini-profile-card">
            {profile.photo_url ? (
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
                {profile.telegram_username
                  ? `@${profile.telegram_username}`
                  : "Telegram profile"}
              </span>
            </div>

            <span className="mini-profile-badge">
              {profile.status || "ACTIVE"}
            </span>
          </div>

          {success && (
            <div
              className="profile-success-overlay"
              onClick={() => setSuccess("")}
            >
              <div
                className="profile-success-modal"
                onClick={(event) => event.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-labelledby="profile-success-title"
              >
                <div className="profile-success-icon">✓</div>
                <h3 id="profile-success-title">Profile Updated!</h3>
                <p>{success}</p>
                <button type="button" onClick={() => setSuccess("")}>
                  Done
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="mini-empty-state">
              <p>⚠️ {error}</p>
            </div>
          )}

          <div className="mini-profile-section">
            <div className="d-flex justify-content-between align-items-center">
              <h3>Account information</h3>

              {!editing && (
                <button
                  type="button"
                  className="profile-edit-btn"
                  onClick={() => {
                    setSuccess("");
                    setError("");
                    setEditing(true);
                  }}
                >
                  Edit
                </button>
              )}
            </div>

            {editing ? (
              <form className="profile-edit-form" onSubmit={saveProfile}>
                <div className="mini-profile-item">
                  <span>👤</span>
                  <div className="w-100">
                    <label htmlFor="first_name">First name</label>
                    <input
                      className="profile-form-input"
                      id="first_name"
                      name="first_name"
                      type="text"
                      value={form.first_name}
                      onChange={handleChange}
                      maxLength={100}
                      autoComplete="given-name"
                    />
                  </div>
                </div>

                <div className="mini-profile-item">
                  <span>👤</span>
                  <div className="w-100">
                    <label htmlFor="last_name">Last name</label>
                    <input
                      className="profile-form-input"
                      id="last_name"
                      name="last_name"
                      type="text"
                      value={form.last_name}
                      onChange={handleChange}
                      maxLength={100}
                      autoComplete="family-name"
                    />
                  </div>
                </div>

                <div className="mini-profile-item">
                  <span>📞</span>
                  <div className="w-100">
                    <label htmlFor="phone">Phone number</label>
                    <input
                      className="profile-form-input"
                      id="phone"
                      name="phone"
                      type="tel"
                      value={form.phone}
                      onChange={handleChange}
                      maxLength={25}
                      placeholder="+251 9..."
                      autoComplete="tel"
                    />
                  </div>
                </div>

                <div className="d-flex gap-2 mt-3">
                  <button
                    className="profile-save-btn"
                    type="submit"
                    disabled={saving}
                  >
                    {saving ? "Saving..." : "Save changes"}
                  </button>

                  <button
                    className="profile-cancel-btn"
                    type="button"
                    onClick={cancelEditing}
                    disabled={saving}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <>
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
                      {profile.telegram_username
                        ? `@${profile.telegram_username}`
                        : "Not connected"}
                    </strong>
                  </div>
                </div>

                <div className="mini-profile-item">
                  <span>🆔</span>
                  <div>
                    <small>Telegram ID</small>
                    <strong>{profile.telegram_id || "Not connected"}</strong>
                  </div>
                </div>

                <div className="mini-profile-item">
                  <span>📞</span>
                  <div>
                    <small>Phone number</small>
                    <strong>{profile.phone || "Not provided"}</strong>
                  </div>
                </div>

                <div className="mini-profile-item">
                  <span>📅</span>
                  <div>
                    <small>Member since</small>
                    <strong>{joinedDate}</strong>
                  </div>
                </div>
              </>
            )}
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

      {!loading && signedIn && (
        <button
          type="button"
          className="mini-profile-setting"
          onClick={loadProfile}
          disabled={saving}
        >
          <span>↻</span>
          Refresh profile
        </button>
      )}
    </div>
  );
}
