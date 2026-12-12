import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";

function formatETB(minorUnits) {
  return `${(Number(minorUnits || 0) / 100).toLocaleString("en-US")} ETB`;
}

function formatDate(date) {
  if (!date) return "Date unavailable";

  return new Date(date).toLocaleDateString("en-ET", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Addis_Ababa",
  });
}

function getTicketStatus(status) {
  return String(status || "VALID").toUpperCase();
}

function getGroupStatus(tickets, contestStatus) {
  const statuses = [...new Set(tickets.map((ticket) => ticket.status))];

  if (statuses.length > 1) return "MIXED";
  if (statuses[0] === "VOID") return "VOID";
  if (statuses[0] === "REFUNDED") return "REFUNDED";
  if (contestStatus === "COMPLETED") return "COMPLETED";
  if (statuses[0] === "VALID") return "VALID";

  return statuses[0] || "UNKNOWN";
}

function getFilterCategory(group) {
  if (group.status === "VOID") return "VOID";
  if (group.status === "REFUNDED") return "REFUNDED";
  if (group.status === "COMPLETED") return "COMPLETED";
  if (group.status === "VALID" || group.status === "MIXED") return "ACTIVE";
  return "OTHER";
}

export default function MyTicketsPage() {
  const [filter, setFilter] = useState("ALL");
  const [groups, setGroups] = useState([]);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function loadTickets() {
      setLoading(true);
      setError("");

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError) throw authError;
        if (cancelled) return;

        if (!user) {
          setSignedIn(false);
          setGroups([]);
          return;
        }

        setSignedIn(true);

        const { data: entries, error: entriesError } = await supabase
          .from("ticket_entries")
          .select(
            "id, ticket_reference, purchase_id, contest_id, contest_number_id, price_paid_minor, status, purchased_at"
          )
          .eq("profile_id", user.id)
          .order("purchased_at", { ascending: false });

        if (entriesError) throw entriesError;
        if (cancelled) return;

        if (!entries?.length) {
          setGroups([]);
          return;
        }

        const contestIds = [
          ...new Set(entries.map((entry) => entry.contest_id)),
        ];
        const numberIds = [
          ...new Set(entries.map((entry) => entry.contest_number_id)),
        ];
        const purchaseIds = [
          ...new Set(entries.map((entry) => entry.purchase_id)),
        ];

        const [
          { data: contests, error: contestsError },
          { data: numbers, error: numbersError },
          { data: purchases, error: purchasesError },
        ] = await Promise.all([
          supabase
            .from("contests")
            .select(
              "id, title, status, draw_at, prize_tiers(prize_amount_minor, display_order)"
            )
            .in("id", contestIds),

          supabase
            .from("contest_numbers")
            .select("id, display_number")
            .in("id", numberIds),

          supabase
            .from("purchases")
            .select(
              "id, purchase_reference, total_minor, currency, status, created_at"
            )
            .in("id", purchaseIds),
        ]);

        if (cancelled) return;

        if (contestsError || numbersError || purchasesError) {
          throw contestsError || numbersError || purchasesError;
        }

        const contestMap = new Map(
          (contests || []).map((contest) => [contest.id, contest])
        );

        const numberMap = new Map(
          (numbers || []).map((number) => [number.id, number])
        );

        const purchaseMap = new Map(
          (purchases || []).map((purchase) => [purchase.id, purchase])
        );

        const mappedTickets = entries.map((entry) => {
          const contest = contestMap.get(entry.contest_id);
          const number = numberMap.get(entry.contest_number_id);
          const purchase = purchaseMap.get(entry.purchase_id);

          const prizeTiers = [...(contest?.prize_tiers || [])].sort(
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
            id: entry.id,
            reference: entry.ticket_reference,
            purchaseId: entry.purchase_id,
            purchaseReference: purchase?.purchase_reference || "Unavailable",
            purchaseStatus: purchase?.status || "Unavailable",
            purchaseTotal: purchase?.total_minor ?? entry.price_paid_minor,
            purchaseCurrency: purchase?.currency || "ETB",
            purchaseDate: formatDate(
              purchase?.created_at || entry.purchased_at
            ),
            contestId: entry.contest_id,
            contest: contest?.title || "Contest",
            contestStatus: contest?.status || "UNKNOWN",
            number: number?.display_number || "—",
            priceMinor: Number(entry.price_paid_minor || 0),
            status: getTicketStatus(entry.status),
            date: formatDate(entry.purchased_at),
            drawDate: formatDate(contest?.draw_at),
            prizeMinor: grandPrize?.prize_amount_minor || 0,
          };
        });

        // Group tickets by purchase AND contest.
        // Separate purchases in the same contest stay separate.
        const grouped = new Map();

        mappedTickets.forEach((ticket) => {
          const key = `${ticket.purchaseId}:${ticket.contestId}`;

          if (!grouped.has(key)) {
            grouped.set(key, {
              id: key,
              purchaseId: ticket.purchaseId,
              purchaseReference: ticket.purchaseReference,
              purchaseStatus: ticket.purchaseStatus,
              purchaseTotal: ticket.purchaseTotal,
              purchaseCurrency: ticket.purchaseCurrency,
              purchaseDate: ticket.purchaseDate,
              contestId: ticket.contestId,
              contest: ticket.contest,
              contestStatus: ticket.contestStatus,
              drawDate: ticket.drawDate,
              prizeMinor: ticket.prizeMinor,
              tickets: [],
            });
          }

          grouped.get(key).tickets.push(ticket);
        });

        const groupedTickets = [...grouped.values()].map((group) => {
          group.tickets.sort((a, b) =>
            String(a.number).localeCompare(String(b.number), undefined, {
              numeric: true,
            })
          );

          group.ticketCount = group.tickets.length;
          group.totalPaid = group.tickets.reduce(
            (sum, ticket) => sum + ticket.priceMinor,
            0
          );
          group.status = getGroupStatus(group.tickets, group.contestStatus);

          return group;
        });

        if (!cancelled) {
          setGroups(groupedTickets);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Could not load your tickets.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }

    loadTickets();

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const filteredGroups = useMemo(() => {
    if (filter === "ALL") return groups;

    return groups.filter((group) => getFilterCategory(group) === filter);
  }, [groups, filter]);

  const totalTickets = groups.reduce(
    (sum, group) => sum + group.ticketCount,
    0
  );

  const activeTickets = groups
    .filter((group) => getFilterCategory(group) === "ACTIVE")
    .reduce((sum, group) => sum + group.ticketCount, 0);

  const completedTickets = groups
    .filter((group) => getFilterCategory(group) === "COMPLETED")
    .reduce((sum, group) => sum + group.ticketCount, 0);

  const totalPaidMinor = groups.reduce(
    (sum, group) => sum + group.totalPaid,
    0
  );

  function refreshTickets() {
    if (loading || refreshing) return;

    setRefreshing(true);
    setReloadKey((key) => key + 1);
  }

  return (
    <div className="mini-page tickets-page">
      <div className="mini-page-heading">
        <div>
          <span className="mini-eyebrow">YOUR ENTRIES</span>
          <h1>My Tickets</h1>
          <p>All your lucky numbers, together.</p>
        </div>

        <div className="mini-ticket-heading-actions">
          <button
            type="button"
            className={`mini-ticket-refresh ${refreshing ? "spinning" : ""}`}
            onClick={refreshTickets}
            disabled={loading || refreshing}
            aria-label="Refresh tickets"
          >
            ↻
          </button>
          <div className="mini-heading-icon">🎟️</div>
        </div>
      </div>

      {/* Ticket Summary */}
      {loading ? (
        <>
          <div className="mini-ticket-summary mini-ticket-summary-skeleton">
            {[1, 2].map((item) => (
              <div key={item}>
                <span className="ticket-summary-skeleton-label skeleton-shimmer" />
                <span className="ticket-summary-skeleton-value skeleton-shimmer" />
              </div>
            ))}
          </div>

          <div className="mini-ticket-extra-summary mini-ticket-summary-skeleton">
            {[1, 2].map((item) => (
              <div key={item}>
                <span className="ticket-summary-skeleton-label skeleton-shimmer" />
                <span className="ticket-summary-skeleton-value skeleton-shimmer" />
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="mini-ticket-summary">
            <div>
              <span>Total tickets</span>
              <strong>{totalTickets}</strong>
            </div>
            <div>
              <span>Active tickets</span>
              <strong>{activeTickets}</strong>
            </div>
          </div>

          <div className="mini-ticket-extra-summary">
            <div>
              <span>Completed tickets</span>
              <strong>{completedTickets}</strong>
            </div>
            <div>
              <span>Total paid</span>
              <strong>{formatETB(totalPaidMinor)}</strong>
            </div>
          </div>
        </>
      )}

      <div className="mini-filter-tabs mini-ticket-filters">
        {[
          { value: "ALL", label: "All" },
          { value: "ACTIVE", label: "Active" },
          { value: "COMPLETED", label: "Completed" },
          { value: "VOID", label: "Void" },
          { value: "REFUNDED", label: "Refunded" },
        ].map((item) => (
          <button
            key={item.value}
            type="button"
            className={filter === item.value ? "active" : ""}
            onClick={() => setFilter(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading && <p className="muted">Loading your tickets...</p>}

      {!loading && !signedIn && (
        <div className="mini-empty-state">
          <span>✈️</span>
          <h3>Connect your Telegram account</h3>
          <p>
            Your tickets will appear here after you sign in through the AYEN
            Telegram Mini App.
          </p>
        </div>
      )}

      {!loading && signedIn && error && (
        <div className="mini-empty-state">
          <span>⚠️</span>
          <h3>Could not load tickets</h3>
          <p>{error}</p>
          <button type="button" onClick={refreshTickets}>
            Try again
          </button>
        </div>
      )}

      {/* Ticket List */}
      {loading && (
        <div className="mini-ticket-list mini-ticket-list-skeleton">
          {[1, 2, 3].map((item) => (
            <div
              className="mini-ticket-card mini-ticket-card-skeleton"
              key={item}
            >
              {/* Contest heading and status */}
              <div className="mini-ticket-top">
                <div className="ticket-skeleton-heading">
                  <span className="ticket-skeleton-title skeleton-shimmer" />
                  <span className="ticket-skeleton-date skeleton-shimmer" />
                </div>

                <span className="ticket-skeleton-status skeleton-shimmer" />
              </div>

              {/* Lucky numbers */}
              <div className="mini-ticket-number-area">
                <div className="mini-ticket-numbers-heading">
                  <span className="ticket-skeleton-label skeleton-shimmer" />
                  <span className="ticket-skeleton-count skeleton-shimmer" />
                </div>

                <div className="mini-number-list mini-grouped-number-list ticket-skeleton-numbers">
                  {[1, 2, 3, 4, 5].map((number) => (
                    <span className="skeleton-shimmer" key={number} />
                  ))}
                </div>
              </div>

              {/* Purchase information */}
              <div className="mini-ticket-bottom">
                <div>
                  <span className="ticket-skeleton-label skeleton-shimmer" />
                  <span className="ticket-skeleton-reference skeleton-shimmer" />
                </div>

                <div className="mini-ticket-price">
                  <span className="ticket-skeleton-label skeleton-shimmer" />
                  <span className="ticket-skeleton-price skeleton-shimmer" />
                </div>
              </div>

              {/* Draw date */}
              <div className="mini-ticket-prize">
                <span className="ticket-skeleton-label skeleton-shimmer" />
                <span className="ticket-skeleton-date-value skeleton-shimmer" />
              </div>

              {/* Details button */}
              <div className="ticket-skeleton-button skeleton-shimmer" />
            </div>
          ))}
        </div>
      )}

      {!loading && signedIn && !error && (
        <div className="mini-ticket-list">
          {filteredGroups.length > 0 ? (
            filteredGroups.map((group) => (
              <div className="mini-ticket-card" key={group.id}>
                <div className="mini-ticket-top">
                  <div>
                    <h3>{group.contest}</h3>
                    <span>{group.purchaseDate}</span>
                  </div>

                  <span className={`mini-status ${group.status.toLowerCase()}`}>
                    {group.status}
                  </span>
                </div>

                <div className="mini-ticket-number-area">
                  <div className="mini-ticket-numbers-heading">
                    <span>Your lucky numbers</span>
                    <span className="mini-ticket-count">
                      {group.ticketCount}{" "}
                      {group.ticketCount === 1 ? "ticket" : "tickets"}
                    </span>
                  </div>

                  <div className="mini-number-list mini-grouped-number-list">
                    {group.tickets.map((ticket) => (
                      <span
                        key={ticket.id}
                        title={`Ticket ${ticket.reference}`}
                      >
                        {ticket.number}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mini-ticket-bottom">
                  <div>
                    <span>Purchase reference</span>
                    <strong>{group.purchaseReference}</strong>
                  </div>

                  <div className="mini-ticket-price">
                    <span>Total paid</span>
                    <strong>{formatETB(group.totalPaid)}</strong>
                  </div>
                </div>

                <div className="mini-ticket-prize">
                  <span>Draw date</span>
                  <strong>{group.drawDate}</strong>
                </div>

                <button
                  type="button"
                  className="mini-ticket-details-btn"
                  onClick={() => setSelectedGroup(group)}
                >
                  View all ticket details
                  <span>›</span>
                </button>
              </div>
            ))
          ) : (
            <div className="mini-empty-state">
              <span>🎟️</span>
              <h3>No tickets found</h3>
              <p>
                {groups.length === 0
                  ? "Your purchased tickets will appear here."
                  : "There are no tickets in this category."}
              </p>
            </div>
          )}
        </div>
      )}

      {selectedGroup && (
        <div
          className="mini-ticket-modal-overlay"
          onClick={() => setSelectedGroup(null)}
        >
          <div
            className="mini-ticket-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ticket-details-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mini-ticket-modal-heading">
              <div>
                <span className="mini-eyebrow">PURCHASE DETAILS</span>
                <h2 id="ticket-details-title">{selectedGroup.contest}</h2>
              </div>

              <button
                type="button"
                onClick={() => setSelectedGroup(null)}
                aria-label="Close ticket details"
              >
                ×
              </button>
            </div>

            <div className="mini-ticket-modal-number">
              <span>Your purchased numbers</span>
              <div className="mini-number-list mini-grouped-number-list">
                {selectedGroup.tickets.map((ticket) => (
                  <span key={ticket.id}>{ticket.number}</span>
                ))}
              </div>
            </div>

            <div className="mini-ticket-detail-row">
              <span>Purchase reference</span>
              <strong>{selectedGroup.purchaseReference}</strong>
            </div>

            <div className="mini-ticket-detail-row">
              <span>Purchase status</span>
              <strong>{selectedGroup.purchaseStatus}</strong>
            </div>

            <div className="mini-ticket-detail-row">
              <span>Number of tickets</span>
              <strong>{selectedGroup.ticketCount}</strong>
            </div>

            <div className="mini-ticket-detail-row">
              <span>Total amount paid</span>
              <strong>{formatETB(selectedGroup.totalPaid)}</strong>
            </div>

            <div className="mini-ticket-detail-row">
              <span>Purchase date</span>
              <strong>{selectedGroup.purchaseDate}</strong>
            </div>

            <div className="mini-ticket-detail-row">
              <span>Contest draw date</span>
              <strong>{selectedGroup.drawDate}</strong>
            </div>

            <div className="mini-ticket-individual-list">
              <h3>Individual ticket references</h3>

              {selectedGroup.tickets.map((ticket) => (
                <div className="mini-ticket-detail-row" key={ticket.id}>
                  <div>
                    <strong>{ticket.number}</strong>
                    <span>{ticket.reference}</span>
                  </div>
                  <span
                    className={`mini-status ${ticket.status.toLowerCase()}`}
                  >
                    {ticket.status}
                  </span>
                </div>
              ))}
            </div>

            <button
              type="button"
              className="mini-ticket-modal-close"
              onClick={() => setSelectedGroup(null)}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
