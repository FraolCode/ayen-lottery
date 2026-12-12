import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import { formatETB } from "@/data/demoContests";

function getSoldPercentage(sold, total) {
  if (!total) return 0;
  return Math.min(100, (sold / total) * 100);
}

function formatDrawDate(date) {
  if (!date) return "Date to be announced";

  return new Date(date).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function formatShortDate(date) {
  if (!date) return "";
  return new Date(date).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

async function getContestStats(contestId) {
  const [
    { data: prizeTiers, error: prizeError },
    { count: totalNumbers, error: totalError },
    { count: soldNumbers, error: soldError },
  ] = await Promise.all([
    supabase
      .from("prize_tiers")
      .select("prize_amount_minor")
      .eq("contest_id", contestId),

    supabase
      .from("contest_numbers")
      .select("id", { count: "exact", head: true })
      .eq("contest_id", contestId),

    supabase
      .from("contest_numbers")
      .select("id", { count: "exact", head: true })
      .eq("contest_id", contestId)
      .eq("status", "SOLD"),
  ]);

  if (prizeError) throw prizeError;
  if (totalError) throw totalError;
  if (soldError) throw soldError;

  const total = totalNumbers || 0;
  const sold = soldNumbers || 0;

  return {
    totalPrizeMinor: (prizeTiers || []).reduce(
      (sum, tier) => sum + Number(tier.prize_amount_minor || 0),
      0
    ),
    totalNumbers: total,
    soldNumbers: sold,
    soldPercentage: getSoldPercentage(sold, total),
  };
}

function ContestProgress({ contest }) {
  return (
    <div className="other-contest-progress">
      <div className="other-contest-progress-info">
        <span>
          {contest.soldNumbers.toLocaleString()} /{" "}
          {contest.totalNumbers.toLocaleString()} sold
        </span>
        <strong>{Math.round(contest.soldPercentage)}%</strong>
      </div>

      <div
        className="other-contest-progress-track"
        role="progressbar"
        aria-label={`${contest.title} tickets sold`}
        aria-valuenow={Math.round(contest.soldPercentage)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span style={{ width: `${contest.soldPercentage}%` }} />
      </div>
    </div>
  );
}

function SectionHeading({ title, subtitle, to, linkText = "View all →" }) {
  return (
    <section className="home-section">
      <div className="section-heading">
        <div>
          <h2>{title}</h2>
          {subtitle && <p className="muted">{subtitle}</p>}
        </div>

        {to && (
          <Link to={to} className="view-all-link">
            {linkText}
          </Link>
        )}
      </div>
    </section>
  );
}

export default function HomePage() {
  const [featured, setFeatured] = useState(null);
  const [featuredLoading, setFeaturedLoading] = useState(true);

  const [otherContests, setOtherContests] = useState([]);
  const [otherContestsLoading, setOtherContestsLoading] = useState(true);

  const [firstName, setFirstName] = useState("");
  const [ticketCount, setTicketCount] = useState(0);
  const [winsCount, setWinsCount] = useState(0);
  const [totalSpentMinor, setTotalSpentMinor] = useState(0);
  const [recentTickets, setRecentTickets] = useState([]);
  const [ticketContests, setTicketContests] = useState({});
  const [activityLoading, setActivityLoading] = useState(true);

  const [recentWinners, setRecentWinners] = useState([]);
  const [winnersLoading, setWinnersLoading] = useState(true);

  // Load the featured live contest.
  useEffect(() => {
    let active = true;

    async function loadFeaturedContest() {
      try {
        setFeaturedLoading(true);

        const { data: contest, error } = await supabase
          .from("contests")
          .select(
            "id, title, status, ticket_price_minor, currency, draw_at, image_url"
          )
          .eq("status", "OPEN")
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle();

        if (error) throw error;

        if (!contest) {
          if (active) setFeatured(null);
          return;
        }

        const stats = await getContestStats(contest.id);

        if (active) {
          setFeatured({ ...contest, ...stats });
        }
      } catch (error) {
        console.error("Failed to load featured contest:", error);
        if (active) setFeatured(null);
      } finally {
        if (active) setFeaturedLoading(false);
      }
    }

    loadFeaturedContest();

    return () => {
      active = false;
    };
  }, []);

  // Load other contests after the featured contest.
  useEffect(() => {
    if (featuredLoading) return;

    let active = true;

    async function loadOtherContests() {
      try {
        setOtherContestsLoading(true);

        let query = supabase
          .from("contests")
          .select(
            "id, title, status, image_url, ticket_price_minor, currency, draw_at"
          )
          .in("status", ["OPEN", "SCHEDULED"])
          .order("draw_at", { ascending: true });

        if (featured?.id) {
          query = query.neq("id", featured.id);
        }

        const { data: contests, error } = await query;

        if (error) throw error;

        const available = (contests || []).slice(0, 10);
        const evenCount = available.length - (available.length % 2);
        const selected = available.slice(0, evenCount);

        if (selected.length === 0) {
          if (active) setOtherContests([]);
          return;
        }

        const contestsWithStats = await Promise.all(
          selected.map(async (contest) => ({
            ...contest,
            ...(await getContestStats(contest.id)),
          }))
        );

        if (active) setOtherContests(contestsWithStats);
      } catch (error) {
        console.error("Failed to load other contests:", error);
        if (active) setOtherContests([]);
      } finally {
        if (active) setOtherContestsLoading(false);
      }
    }

    loadOtherContests();

    return () => {
      active = false;
    };
  }, [featured?.id, featuredLoading]);
  // Load the signed-in user's profile and ticket activity.
  useEffect(() => {
    let active = true;

    async function loadActivity() {
      try {
        setActivityLoading(true);

        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError) throw authError;

        if (!user) {
          if (active) {
            setFirstName("");
            setTicketCount(0);
            setWinsCount(0);
            setTotalSpentMinor(0);
            setRecentTickets([]);
            setTicketContests({});
          }
          return;
        }

        const [
          { data: profile, error: profileError },
          { count, error: countError },
          { data: tickets, error: ticketsError },
          { data: allTickets, error: allTicketsError },
        ] = await Promise.all([
          supabase
            .from("profiles")
            .select("first_name")
            .eq("id", user.id)
            .maybeSingle(),

          supabase
            .from("ticket_entries")
            .select("id", { count: "exact", head: true })
            .eq("profile_id", user.id),

          supabase
            .from("ticket_entries")
            .select("id, ticket_reference, contest_id, status, purchased_at")
            .eq("profile_id", user.id)
            .order("purchased_at", { ascending: false })
            .limit(3),

          supabase
            .from("ticket_entries")
            .select("contest_number_id, price_paid_minor")
            .eq("profile_id", user.id),
        ]);

        if (profileError) throw profileError;
        if (countError) throw countError;
        if (ticketsError) throw ticketsError;
        if (allTicketsError) throw allTicketsError;

        const ticketRows = allTickets || [];

        const totalSpent = ticketRows.reduce(
          (sum, ticket) => sum + Number(ticket.price_paid_minor || 0),
          0
        );

        const numberIds = [
          ...new Set(
            ticketRows.map((ticket) => ticket.contest_number_id).filter(Boolean)
          ),
        ];

        let wins = 0;

        if (numberIds.length > 0) {
          const { count: winningCount, error: winsError } = await supabase
            .from("draw_results")
            .select("id", { count: "exact", head: true })
            .in("contest_number_id", numberIds);

          if (winsError) throw winsError;

          wins = winningCount || 0;
        }

        const contestIds = [
          ...new Set((tickets || []).map((ticket) => ticket.contest_id)),
        ];

        let contestMap = {};

        if (contestIds.length > 0) {
          const { data: contests, error: contestsError } = await supabase
            .from("contests")
            .select("id, title")
            .in("id", contestIds);

          if (contestsError) throw contestsError;

          contestMap = Object.fromEntries(
            (contests || []).map((contest) => [contest.id, contest.title])
          );
        }

        if (active) {
          setFirstName(profile?.first_name || "");
          setTicketCount(count || 0);
          setWinsCount(wins);
          setTotalSpentMinor(totalSpent);
          setRecentTickets(tickets || []);
          setTicketContests(contestMap);
        }
      } catch (error) {
        console.error("Failed to load user activity:", error);
      } finally {
        if (active) setActivityLoading(false);
      }
    }

    loadActivity();

    return () => {
      active = false;
    };
  }, []);

  // Load the latest completed draw results.
  useEffect(() => {
    let active = true;

    async function loadRecentWinners() {
      try {
        setWinnersLoading(true);

        const { data: draws, error: drawsError } = await supabase
          .from("draws")
          .select("id, contest_id, completed_at")
          .not("completed_at", "is", null)
          .order("completed_at", { ascending: false })
          .limit(5);

        if (drawsError) throw drawsError;

        if (!draws?.length) {
          if (active) setRecentWinners([]);
          return;
        }

        const drawIds = draws.map((draw) => draw.id);

        const { data: results, error: resultsError } = await supabase
          .from("draw_results")
          .select(
            "id, draw_id, prize_tier_id, contest_number_id, winning_position"
          )
          .in("draw_id", drawIds)
          .order("winning_position", { ascending: true })
          .limit(6);

        if (resultsError) throw resultsError;

        if (!results?.length) {
          if (active) setRecentWinners([]);
          return;
        }

        const numberIds = [
          ...new Set(results.map((result) => result.contest_number_id)),
        ];

        const prizeIds = [
          ...new Set(results.map((result) => result.prize_tier_id)),
        ];

        const contestIds = [...new Set(draws.map((draw) => draw.contest_id))];

        const [
          { data: numbers, error: numbersError },
          { data: prizes, error: prizesError },
          { data: contests, error: contestsError },
        ] = await Promise.all([
          supabase
            .from("contest_numbers")
            .select("id, display_number")
            .in("id", numberIds),

          supabase
            .from("prize_tiers")
            .select("id, name, prize_amount_minor")
            .in("id", prizeIds),

          supabase.from("contests").select("id, title").in("id", contestIds),
        ]);

        if (numbersError) throw numbersError;
        if (prizesError) throw prizesError;
        if (contestsError) throw contestsError;

        const numberMap = Object.fromEntries(
          (numbers || []).map((number) => [number.id, number.display_number])
        );

        const prizeMap = Object.fromEntries(
          (prizes || []).map((prize) => [prize.id, prize])
        );

        const contestMap = Object.fromEntries(
          (contests || []).map((contest) => [contest.id, contest.title])
        );

        const drawMap = Object.fromEntries(
          draws.map((draw) => [draw.id, draw])
        );

        const winners = results.map((result) => {
          const draw = drawMap[result.draw_id];
          const prize = prizeMap[result.prize_tier_id];

          return {
            id: result.id,
            number: numberMap[result.contest_number_id] || "—",
            prizeName: prize?.name || "Prize winner",
            prizeAmountMinor: Number(prize?.prize_amount_minor || 0),
            contestTitle: contestMap[draw?.contest_id] || "AYEN Contest",
            completedAt: draw?.completed_at,
            winningPosition: result.winning_position,
          };
        });

        if (active) setRecentWinners(winners);
      } catch (error) {
        console.error("Failed to load recent winners:", error);
        if (active) setRecentWinners([]);
      } finally {
        if (active) setWinnersLoading(false);
      }
    }

    loadRecentWinners();

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="home-page ayen-home">
      {/* Welcome */}
      <section className="home-welcome">
        <div>
          <span className="home-welcome-eyebrow">WELCOME TO AYEN</span>
          <h1>Welcome back{firstName ? `, ${firstName}` : ""} 👋</h1>
          <p>Your next chance to win could be right here.</p>
        </div>
        <div className="home-welcome-icon">✨</div>
      </section>

      {/* Live Jackpot */}
      <section
        id="live-jackpot"
        className={`jackpot-banner ayen-jackpot ${
          featuredLoading ? "jackpot-banner-loading" : ""
        }`}
      >
        {featuredLoading ? (
          <div className="jackpot-skeleton">
            <div className="jackpot-skeleton-image skeleton-shimmer" />

            <div className="jackpot-skeleton-content">
              <span className="skeleton-line skeleton-label skeleton-shimmer" />
              <span className="skeleton-line skeleton-title skeleton-shimmer" />
              <span className="skeleton-line skeleton-description skeleton-shimmer" />

              <div className="jackpot-skeleton-progress">
                <span className="skeleton-line skeleton-progress-text skeleton-shimmer" />
                <span className="skeleton-line skeleton-progress-percent skeleton-shimmer" />
              </div>

              <div className="skeleton-progress-track skeleton-shimmer" />

              <span className="skeleton-button skeleton-shimmer" />
            </div>
          </div>
        ) : (
          <>
            <img
              src={featured?.image_url || "/images/section/our-jackpot.png"}
              alt={featured ? `${featured.title} prize` : "AYEN jackpot"}
              className="jackpot-banner-image"
            />

            <div className="jackpot-banner-content">
              {featured ? (
                <>
                  <span className="banner-label">🔥 LIVE JACKPOT</span>
                  <h2>{featured.title}</h2>

                  <p>
                    Win a grand prize of{" "}
                    <strong>{formatETB(featured.totalPrizeMinor / 100)}</strong>
                  </p>

                  <div className="jackpot-progress">
                    <div className="jackpot-progress-info">
                      <span>
                        {featured.soldNumbers.toLocaleString()} numbers sold
                      </span>
                      <strong>{Math.round(featured.soldPercentage)}%</strong>
                    </div>

                    <div className="jackpot-progress-track">
                      <span
                        style={{
                          width: `${featured.soldPercentage}%`,
                        }}
                      />
                    </div>
                  </div>

                  <Link
                    to={`/contest/${featured.id}`}
                    className="banner-button"
                  >
                    Play now <span>→</span>
                  </Link>
                </>
              ) : (
                <>
                  <span className="banner-label">✨ AYEN LOTTERY</span>
                  <h2>Something exciting is coming.</h2>
                  <p>Explore available contests and find your next chance.</p>
                  <Link to="/contests" className="banner-button">
                    Explore contests <span>→</span>
                  </Link>
                </>
              )}
            </div>
          </>
        )}
      </section>

      {/* Other Contests */}
      <section className="home-section other-contests-section">
        <SectionHeading
          title="Other Contests"
          subtitle="Find your next chance to win."
          to="/contests"
        />

        {otherContestsLoading ? (
          <div className="other-contests-grid">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                className="other-contest-card other-contest-skeleton"
                key={index}
              >
                <div className="other-contest-image skeleton-shimmer" />

                <div className="other-contest-body">
                  <span className="skeleton-line skeleton-tag skeleton-shimmer" />

                  <span className="skeleton-line skeleton-contest-title skeleton-shimmer" />

                  <span className="skeleton-line skeleton-prize skeleton-shimmer" />

                  <div className="skeleton-contest-progress">
                    <span className="skeleton-line skeleton-progress-label skeleton-shimmer" />
                    <span className="skeleton-line skeleton-progress-value skeleton-shimmer" />
                  </div>

                  <div className="skeleton-progress-track skeleton-shimmer" />

                  <div className="other-contest-footer">
                    <span className="skeleton-line skeleton-ticket skeleton-shimmer" />
                    <span className="skeleton-line skeleton-play skeleton-shimmer" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : otherContests.length > 0 ? (
          <div className="other-contests-grid">
            {otherContests.map((contest) => (
              <Link
                to={`/contest/${contest.id}`}
                className="other-contest-card"
                key={contest.id}
              >
                <div className="other-contest-image">
                  <img
                    src={contest.image_url || "/images/section/our-jackpot.png"}
                    alt={`${contest.title} prize`}
                  />
                  <div className="other-contest-image-fade" />
                </div>

                <div className="other-contest-body">
                  <span className="other-contest-tag">
                    {contest.status === "SCHEDULED" ? "UPCOMING" : "LIVE"}
                  </span>

                  <h3 title={contest.title}>{contest.title}</h3>

                  <p className="other-contest-prize">
                    {formatETB(contest.totalPrizeMinor / 100)}
                  </p>

                  <ContestProgress contest={contest} />

                  <div className="other-contest-footer">
                    <span>
                      {formatETB(Number(contest.ticket_price_minor) / 100)} /
                      number
                    </span>
                    <span className="other-contest-play">Play →</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="home-empty-contests">
            <span>🎟️</span>
            <h3>No other contests yet</h3>
            <p>Check back soon for more opportunities.</p>
            <Link to="/contests">Explore contests →</Link>
          </div>
        )}
      </section>

      {/* Your Activity */}
      <section className="home-section home-activity-section">
        <SectionHeading
          title="Your Activity"
          subtitle="A quick look at your AYEN tickets."
          to="/tickets"
          linkText="My tickets →"
        />

        {activityLoading ? (
          <div className="home-activity-skeleton">
            {/* Statistics skeleton */}
            <div className="home-activity-summary-grid">
              {[1, 2, 3].map((item) => (
                <div
                  className="home-activity-stat activity-stat-skeleton"
                  key={item}
                >
                  <span className="activity-skeleton-icon skeleton-shimmer" />
                  <span className="activity-skeleton-number skeleton-shimmer" />
                  <span className="activity-skeleton-label skeleton-shimmer" />
                </div>
              ))}
            </div>

            {/* Recent tickets skeleton */}
            <div className="home-ticket-list">
              {[1, 2].map((item) => (
                <div className="home-ticket-skeleton" key={item}>
                  <span className="activity-ticket-skeleton-icon skeleton-shimmer" />

                  <div className="activity-ticket-skeleton-details">
                    <span className="activity-skeleton-ticket-title skeleton-shimmer" />
                    <span className="activity-skeleton-ticket-subtitle skeleton-shimmer" />
                  </div>

                  <span className="activity-skeleton-ticket-status skeleton-shimmer" />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="home-activity-summary-grid">
              <div className="home-activity-stat">
                <span className="home-stat-icon">🎟️</span>
                <strong>{ticketCount.toLocaleString()}</strong>
                <span>My Tickets</span>
              </div>

              <div className="home-activity-stat">
                <span className="home-stat-icon">🏆</span>
                <strong>{winsCount.toLocaleString()}</strong>
                <span>Wins</span>
              </div>

              <div className="home-activity-stat">
                <span className="home-stat-icon">💰</span>
                <strong>{formatETB(totalSpentMinor / 100)}</strong>
                <span>ETB Spent</span>
              </div>
            </div>

            {recentTickets.length > 0 ? (
              <div className="home-ticket-list">
                {recentTickets.map((ticket) => (
                  <div className="home-ticket-item" key={ticket.id}>
                    <div className="home-ticket-icon">🎫</div>

                    <div className="home-ticket-details">
                      <strong>
                        {ticketContests[ticket.contest_id] || "AYEN Contest"}
                      </strong>
                      <span>
                        {ticket.ticket_reference || "Ticket"} ·{" "}
                        {formatShortDate(ticket.purchased_at)}
                      </span>
                    </div>

                    <span className="home-ticket-status">
                      {ticket.status || "Purchased"}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="home-no-tickets">
                <span>🎟️</span>
                <div>
                  <strong>No tickets yet</strong>
                  <p>Join a contest and your tickets will appear here.</p>
                </div>
                <Link to="/contests">Explore →</Link>
              </div>
            )}
          </>
        )}
      </section>

      {/* Recent Winners */}
      <section className="home-section home-winners-section">
        <SectionHeading
          title="Recent Winners"
          subtitle="Winning numbers from completed draws."
          to="/results"
        />

        {winnersLoading ? (
          <div className="home-winners-list">
            {[1, 2, 3].map((item) => (
              <div className="home-winner-skeleton" key={item}>
                <span />
                <div>
                  <span />
                  <span />
                </div>
              </div>
            ))}
          </div>
        ) : recentWinners.length > 0 ? (
          <div className="home-winners-list">
            {recentWinners.map((winner) => (
              <div className="home-winner-item" key={winner.id}>
                <div className="home-winner-number">{winner.number}</div>

                <div className="home-winner-details">
                  <strong>{winner.prizeName}</strong>
                  <span>
                    {winner.contestTitle} ·{" "}
                    {formatShortDate(winner.completedAt)}
                  </span>
                </div>

                <div className="home-winner-amount">
                  {formatETB(winner.prizeAmountMinor / 100)}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="home-empty-winners">
            <span>🏆</span>
            <strong>Results are coming soon</strong>
            <p>Completed draw results will appear here.</p>
          </div>
        )}
      </section>

      {/* How AYEN Works */}
      <section className="home-section home-how-section">
        <SectionHeading
          title="How AYEN Works"
          subtitle="Three simple steps to get started."
        />

        <div className="home-how-steps">
          <div className="home-how-step">
            <div className="home-how-number">01</div>
            <div className="home-how-icon">🎯</div>
            <div className="home-how-content">
              <h3>Choose your numbers</h3>
              <p>Find a contest you like and select your lucky numbers.</p>
            </div>
          </div>

          <div className="home-how-connector" />

          <div className="home-how-step">
            <div className="home-how-number">02</div>
            <div className="home-how-icon">🎟️</div>
            <div className="home-how-content">
              <h3>Get your tickets</h3>
              <p>Complete your payment and confirm your contest entry.</p>
            </div>
          </div>

          <div className="home-how-connector" />

          <div className="home-how-step">
            <div className="home-how-number">03</div>
            <div className="home-how-icon">🏆</div>
            <div className="home-how-content">
              <h3>Follow the draw</h3>
              <p>Check the draw results and see if your numbers win.</p>
            </div>
          </div>
        </div>

        <Link to="/contests" className="home-how-button">
          Explore contests <span>→</span>
        </Link>
      </section>

      {/* Trust and transparency 
      <section className="home-trust-section">
        <div className="home-trust-icon">🛡️</div>
        <div>
          <h3>Play with confidence</h3>
          <p>
            Follow completed draw results and check your tickets
            whenever you need to.
          </p>
          <Link to="/results">View draw results →</Link>
        </div>
      </section>*/}
    </div>
  );
}
