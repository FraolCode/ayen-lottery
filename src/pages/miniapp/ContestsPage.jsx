
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/lib/supabase";

const filters = [
  { label: "All", value: "all" },
  { label: "Open", value: "open" },
  { label: "Upcoming", value: "upcoming" },
  { label: "Closed", value: "closed" },
  { label: "Completed", value: "completed" },
];

function formatETB(amount) {
  return `${Number(amount || 0).toLocaleString("en-US")} ETB`;
}

function formatDate(date) {
  if (!date) return "Date to be announced";

  return new Date(date).toLocaleDateString("en-ET", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Addis_Ababa",
  });
}

function mapStatus(status) {
  const statuses = {
    OPEN: "open",
    SCHEDULED: "upcoming",
    CLOSED: "closed",
    COMPLETED: "completed",
  };

  return statuses[status] || "completed";
}

function statusLabel(status) {
  const labels = {
    OPEN: "● Open",
    SCHEDULED: "◷ Upcoming",
    CLOSED: "● Closed",
    COMPLETED: "✓ Completed",
  };

  return labels[status] || status;
}

export default function ContestsPage() {
  const [activeFilter, setActiveFilter] = useState("all");
  const [search, setSearch] = useState("");

  const [contests, setContests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function loadContests() {
      setLoading(true);
      setError("");

      const { data, error: contestError } = await supabase
        .from("contests")
        .select("*, prize_tiers(*)")
        .in("status", ["OPEN", "SCHEDULED", "CLOSED", "COMPLETED"])
        .order("draw_at", { ascending: true });

      if (contestError) {
        if (!cancelled) {
          setError(contestError.message);
          setLoading(false);
        }
        return;
      }

      const contestsWithCounts = await Promise.all(
        (data || []).map(async (contest) => {
          const [soldResult, availableResult] = await Promise.all([
            supabase
              .from("contest_numbers")
              .select("id", { count: "exact", head: true })
              .eq("contest_id", contest.id)
              .eq("status", "SOLD"),

            supabase
              .from("contest_numbers")
              .select("id", { count: "exact", head: true })
              .eq("contest_id", contest.id)
              .eq("status", "AVAILABLE"),
          ]);

          const countError = soldResult.error || availableResult.error;

          if (countError) {
            console.error(
              `Could not load number counts for ${contest.title}:`,
              countError.message
            );
          }

          const prizeTiers = [...(contest.prize_tiers || [])].sort(
            (a, b) => a.display_order - b.display_order
          );

          const grandPrize = prizeTiers.reduce(
            (highest, tier) =>
              Number(tier.prize_amount_minor) >
              Number(highest?.prize_amount_minor || 0)
                ? tier
                : highest,
            null
          );

          return {
            id: contest.id,
            title: contest.title,
            description: contest.description || "",
            tag: contest.title.toUpperCase(),
            status: mapStatus(contest.status),
            originalStatus: contest.status,
            prize: Number(grandPrize?.prize_amount_minor || 0) / 100,
            ticketPrice: Number(contest.ticket_price_minor || 0) / 100,
            drawDate: formatDate(contest.draw_at),
            sold: countError ? null : soldResult.count || 0,
            available: countError ? null : availableResult.count || 0,
            total:
              Number(contest.number_end) -
              Number(contest.number_start) +
              1,
          };
        })
      );

      if (!cancelled) {
        setContests(contestsWithCounts);
        setLoading(false);
      }
    }

    loadContests();

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const filteredContests = useMemo(() => {
    const searchTerm = search.trim().toLowerCase();

    return contests.filter((contest) => {
      const matchesFilter =
        activeFilter === "all" || contest.status === activeFilter;

      const matchesSearch =
        contest.title.toLowerCase().includes(searchTerm) ||
        contest.description.toLowerCase().includes(searchTerm);

      return matchesFilter && matchesSearch;
    });
  }, [contests, activeFilter, search]);

  function refreshContests() {
    setReloadKey((current) => current + 1);
  }

  return (
    <div className="contests-page">
      <section className="contests-intro">
        <p className="eyebrow">FIND YOUR NEXT CHANCE</p>
        <h1>All contests</h1>
        <p className="muted">
          Explore our contests and find the one you want to play.
        </p>
      </section>

      <div className="contest-search">
        <span>⌕</span>
        <input
          type="search"
          placeholder="Search contests..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label="Search contests"
        />
      </div>

      <div className="contest-filters" aria-label="Filter contests">
        {filters.map((filter) => (
          <button
            key={filter.value}
            type="button"
            className={`filter-button ${
              activeFilter === filter.value ? "active" : ""
            }`}
            onClick={() => setActiveFilter(filter.value)}
            aria-pressed={activeFilter === filter.value}
          >
            {filter.label}
            {filter.value === "all" && <span>{contests.length}</span>}
          </button>
        ))}
      </div>

      <div className="contests-results-heading">
        <h2>
          {activeFilter === "all"
            ? "All contests"
            : `${filters.find((item) => item.value === activeFilter)?.label} contests`}
        </h2>

        <div className="d-flex align-items-center gap-2">
          <span>{filteredContests.length} found</span>
          <button
  type="button"
  className="contest-refresh-btn"
  onClick={refreshContests}
  disabled={loading}
  aria-label="Refresh contests"
  title="Refresh contests"
>
  <span className={loading ? "refresh-spinning" : ""}>↻</span>
</button>
        </div>
      </div>

      {loading && (
        <p className="muted">Loading contests...</p>
      )}

      {error && (
        <div className="empty-contests">
          <h3>Could not load contests</h3>
          <p>{error}</p>
          <button
            type="button"
            className="text-link"
            onClick={refreshContests}
          >
            Try again
          </button>
        </div>
      )}

      {!loading && !error && (
        <div className="contest-list">
          {filteredContests.map((contest) => {
            const percentage =
              contest.sold !== null && contest.total > 0
                ? Math.min(
                    100,
                    Math.round((contest.sold / contest.total) * 100)
                  )
                : 0;

            return (
              <article className="contest-card" key={contest.id}>
                <div className="contest-card-top">
                  <span className="contest-tag">{contest.tag}</span>

                  <span className={`status-pill ${contest.status}`}>
                    {statusLabel(contest.originalStatus)}
                  </span>
                </div>

                <h3>{contest.title}</h3>

                {contest.description && (
                  <p className="muted">{contest.description}</p>
                )}

                <p className="prize-label">GRAND PRIZE</p>
                <p className="prize-value">
                  {formatETB(contest.prize)}
                </p>

                <div className="contest-meta">
                  <span>{formatETB(contest.ticketPrice)} / number</span>
                  <span>{contest.drawDate}</span>
                </div>

                {contest.originalStatus !== "SCHEDULED" && (
                  <>
                    <div className="contest-meta sales-meta">
                      <span>Numbers sold</span>
                      <span>
                        {contest.sold === null
                          ? "Unavailable"
                          : `${contest.sold.toLocaleString()} / ${contest.total.toLocaleString()}`}
                      </span>
                    </div>

                    {contest.available !== null && (
                      <div className="contest-meta">
                        <span>Available numbers</span>
                        <span>{contest.available.toLocaleString()}</span>
                      </div>
                    )}

                    <div className="progress-track">
                      <span style={{ width: `${percentage}%` }} />
                    </div>
                  </>
                )}

                {contest.status === "open" ? (
                  <Link
                    to={`/contest/${contest.id}`}
                    className="primary-button"
                  >
                    Choose lucky numbers <span>→</span>
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="primary-button disabled-contest-button"
                    disabled
                  >
                    {contest.originalStatus === "SCHEDULED"
                      ? "Coming soon"
                      : contest.originalStatus === "CLOSED"
                      ? "Sales closed"
                      : "Contest ended"}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}

      {!loading && !error && filteredContests.length === 0 && (
        <div className="empty-contests">
          <span>⌕</span>
          <h3>No contests found</h3>
          <p>Try another search or select a different filter.</p>
          <button
            type="button"
            className="text-link"
            onClick={() => {
              setSearch("");
              setActiveFilter("all");
            }}
          >
            Clear filters
          </button>
        </div>
      )}

      <p className="demo-notice">
        Live contest information. Ticket reservations and purchases are not
        enabled yet.
      </p>
    </div>
  );
}
