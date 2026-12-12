import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/lib/supabase";

const filters = [
  { label: "All", value: "all" },
  { label: "Open", value: "open" },
  { label: "Upcoming", value: "upcoming" },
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

  return statuses[status] || "closed";
}

function statusLabel(status) {
  const labels = {
    OPEN: "● Open",
    SCHEDULED: "◷ Upcoming",
    CLOSED: "● Awaiting Draw",
    COMPLETED: "✓ Completed",
  };

  return labels[status] || "Unavailable";
}

function ContestSkeletonCard() {
  return (
    <article className="contest-card contest-card-skeleton" aria-hidden="true">
      <div className="skeleton-image skeleton-shimmer" />

      <div className="contest-card-top">
        <div className="skeleton-tag skeleton-shimmer" />
        <div className="skeleton-status skeleton-shimmer" />
      </div>

      <div className="skeleton-title skeleton-shimmer" />
      <div className="skeleton-description skeleton-shimmer" />
      <div className="skeleton-description short skeleton-shimmer" />

      <div className="skeleton-prize-label skeleton-shimmer" />
      <div className="skeleton-prize skeleton-shimmer" />

      <div className="skeleton-meta-row">
        <div className="skeleton-meta skeleton-shimmer" />
        <div className="skeleton-meta skeleton-shimmer" />
      </div>

      <div className="skeleton-meta-row">
        <div className="skeleton-meta skeleton-shimmer" />
        <div className="skeleton-meta skeleton-shimmer" />
      </div>

      <div className="skeleton-progress skeleton-shimmer" />

      <div className="skeleton-meta-row">
        <div className="skeleton-meta skeleton-shimmer" />
        <div className="skeleton-meta skeleton-shimmer" />
      </div>

      <div className="skeleton-button skeleton-shimmer" />
    </article>
  );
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
          // Completed and upcoming contests don't need live sales counts.
          let sold = null;
          let available = null;
          let countError = null;

          if (contest.status === "OPEN" || contest.status === "CLOSED") {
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

            countError = soldResult.error || availableResult.error;

            if (countError) {
              console.error(
                `Could not load number counts for ${contest.title}:`,
                countError.message
              );
            } else {
              sold = soldResult.count || 0;
              available = availableResult.count || 0;
            }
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

          const total =
            Number(contest.number_end) - Number(contest.number_start) + 1;

          return {
            id: contest.id,
            title: contest.title,
            image: contest.image_url || "/images/section/our-jackpot.png",
            description: contest.description?.trim() || "",
            tag: contest.title.toUpperCase(),
            status: mapStatus(contest.status),
            originalStatus: contest.status,
            prize: Number(grandPrize?.prize_amount_minor || 0) / 100,
            ticketPrice: Number(contest.ticket_price_minor || 0) / 100,
            drawDate: formatDate(contest.draw_at),
            sold,
            available,
            total,
            countError: Boolean(countError),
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
        activeFilter === "all"
          ? contest.status !== "completed"
          : contest.status === activeFilter;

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
          </button>
        ))}
      </div>

      <div className="contests-results-heading">
        <h2>
          {loading
            ? "Loading contests"
            : activeFilter === "all"
              ? `${filteredContests.length} Contests found`
              : `${filters.find((item) => item.value === activeFilter)?.label} contests`}
        </h2>

        <div className="d-flex align-items-center gap-2">
          {loading ? (
            <div className="skeleton-count skeleton-shimmer" />
          ) : (
            <span>{filteredContests.length} found</span>
          )}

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
        <div className="contest-list contest-skeleton-list">
          {Array.from({ length: 3 }).map((_, index) => (
            <ContestSkeletonCard key={index} />
          ))}
        </div>
      )}

      {error && (
        <div className="empty-contests">
          <h3>Could not load contests</h3>
          <p>{error}</p>
          <button type="button" className="text-link" onClick={refreshContests}>
            Try again
          </button>
        </div>
      )}

      {loading ? (
        <div className="contest-list">
          {Array.from({ length: 4 }).map((_, index) => (
            <article className="contest-card contest-card-skeleton" key={index}>
              <div className="contest-card-image contest-skeleton-shimmer" />

              <div className="contest-skeleton-top">
                <span className="contest-skeleton-tag contest-skeleton-shimmer" />
                <span className="contest-skeleton-status contest-skeleton-shimmer" />
              </div>

              <span className="contest-skeleton-title contest-skeleton-shimmer" />

              <span className="contest-skeleton-description contest-skeleton-shimmer" />

              <span className="contest-skeleton-prize-label contest-skeleton-shimmer" />
              <span className="contest-skeleton-prize-value contest-skeleton-shimmer" />

              <div className="contest-skeleton-meta">
                <span className="contest-skeleton-shimmer" />
                <span className="contest-skeleton-shimmer" />
              </div>

              <div className="contest-skeleton-meta">
                <span className="contest-skeleton-shimmer" />
                <span className="contest-skeleton-shimmer" />
              </div>

              <div className="contest-skeleton-progress contest-skeleton-shimmer" />

              <div className="contest-skeleton-meta">
                <span className="contest-skeleton-shimmer" />
                <span className="contest-skeleton-shimmer" />
              </div>

              <div className="contest-skeleton-button contest-skeleton-shimmer" />
            </article>
          ))}
        </div>
      ) : !error ? (
        <div className="contest-list">
          {filteredContests.map((contest) => {
            const percentage =
              contest.sold !== null && contest.total > 0
                ? Math.min(
                    100,
                    Math.round((contest.sold / contest.total) * 100)
                  )
                : 0;

            const isCompleted = contest.originalStatus === "COMPLETED";
            const isUpcoming = contest.originalStatus === "SCHEDULED";
            const isClosed = contest.originalStatus === "CLOSED";
            const isOpen = contest.originalStatus === "OPEN";

            return (
              <article className="contest-card" key={contest.id}>
                <div className="contest-card-image">
                  <img src={contest.image} alt={contest.title} loading="lazy" />
                </div>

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
                <p className="prize-value">{formatETB(contest.prize)}</p>

                <div className="contest-meta">
                  <span>{formatETB(contest.ticketPrice)} / number</span>
                  <span className="contest-date">{contest.drawDate}</span>
                </div>

                {!isCompleted && !isUpcoming && (
                  <>
                    <div className="contest-meta sales-meta">
                      <span>
                        {isClosed ? "Final numbers sold" : "Numbers sold"}
                      </span>
                      <span>
                        {contest.countError
                          ? "Unavailable"
                          : `${(contest.sold || 0).toLocaleString()} / ${contest.total.toLocaleString()}`}
                      </span>
                    </div>

                    {!contest.countError && (
                      <>
                        {isOpen && contest.sold === 0 && (
                          <p className="contest-sales-note">
                            No numbers sold yet.
                          </p>
                        )}

                        <div className="progress-track">
                          <span style={{ width: `${percentage}%` }} />
                        </div>
                      </>
                    )}

                    {contest.available !== null && (
                      <div className="contest-meta">
                        <span>Available numbers</span>
                        <span>{contest.available.toLocaleString()}</span>
                      </div>
                    )}
                  </>
                )}

                {isCompleted ? (
                  <Link to="/results" className="primary-button">
                    View Winning Numbers <span>→</span>
                  </Link>
                ) : isOpen ? (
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
                    {isUpcoming
                      ? "Coming soon"
                      : isClosed
                        ? "Awaiting draw"
                        : "Unavailable"}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      ) : null}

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
    </div>
  );
}
