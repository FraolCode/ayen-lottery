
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
  if (status === "OPEN") return "open";
  if (status === "SCHEDULED") return "upcoming";
  if (status === "CLOSED") return "upcoming";
  return "completed";
}

function statusLabel(status) {
  if (status === "OPEN") return "● Open";
  if (status === "SCHEDULED") return "◷ Upcoming";
  if (status === "CLOSED") return "● Closed";
  return "✓ Completed";
}

export default function ContestsPage() {
  const [activeFilter, setActiveFilter] = useState("all");
  const [search, setSearch] = useState("");

  const [contests, setContests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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
          const { count, error: countError } = await supabase
            .from("contest_numbers")
            .select("id", { count: "exact", head: true })
            .eq("contest_id", contest.id)
            .eq("status", "SOLD");

          if (countError) {
            console.error(
              `Could not load sold numbers for ${contest.title}:`,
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
            ticketPrice: Number(contest.ticket_price_minor) / 100,
            drawDate: formatDate(contest.draw_at),
            sold: countError ? 0 : count || 0,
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
  }, []);

  const filteredContests = useMemo(() => {
    return contests.filter((contest) => {
      const matchesFilter =
        activeFilter === "all" || contest.status === activeFilter;

      const matchesSearch = contest.title
        .toLowerCase()
        .includes(search.toLowerCase().trim());

      return matchesFilter && matchesSearch;
    });
  }, [contests, activeFilter, search]);

  return (
    <div className="contests-page">
      <section className="contests-intro">
        <p className="eyebrow">FIND YOUR NEXT CHANCE</p>
        <h1>All contests</h1>
        <p className="muted">
          Explore our contests and find the one you want to play.
        </p>
      </section>

      {/* Search */}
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

      {/* Filters */}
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

      {/* Results */}
      <div className="contests-results-heading">
        <h2>
          {activeFilter === "all"
            ? "All contests"
            : `${filters.find((item) => item.value === activeFilter)?.label} contests`}
        </h2>
        <span>{filteredContests.length} found</span>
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
            onClick={() => window.location.reload()}
          >
            Try again
          </button>
        </div>
      )}

      {!loading && !error && (
        <div className="contest-list">
          {filteredContests.map((contest) => {
            const percentage =
              contest.total > 0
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
                        {contest.sold.toLocaleString()} /{" "}
                        {contest.total.toLocaleString()}
                      </span>
                    </div>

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
