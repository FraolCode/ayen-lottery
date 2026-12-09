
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

export default function MyTicketsPage() {
  const [filter, setFilter] = useState("ALL");
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadTickets() {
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
        setTickets([]);
        setLoading(false);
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

      if (cancelled) return;

      if (entriesError) {
        setError(entriesError.message);
        setLoading(false);
        return;
      }

      if (!entries?.length) {
        setTickets([]);
        setLoading(false);
        return;
      }

      const contestIds = [
        ...new Set(entries.map((entry) => entry.contest_id)),
      ];

      const numberIds = [
        ...new Set(entries.map((entry) => entry.contest_number_id)),
      ];

      const [
        { data: contests, error: contestsError },
        { data: numbers, error: numbersError },
      ] = await Promise.all([
        supabase
          .from("contests")
          .select("id, title, status, draw_at, prize_tiers(prize_amount_minor, display_order)")
          .in("id", contestIds),

        supabase
          .from("contest_numbers")
          .select("id, display_number")
          .in("id", numberIds),
      ]);

      if (cancelled) return;

      if (contestsError || numbersError) {
        setError(
          contestsError?.message ||
            numbersError?.message ||
            "Could not load ticket details."
        );
        setLoading(false);
        return;
      }

      const contestMap = new Map(
        (contests || []).map((contest) => [contest.id, contest])
      );

      const numberMap = new Map(
        (numbers || []).map((number) => [number.id, number])
      );

      const mappedTickets = entries.map((entry) => {
        const contest = contestMap.get(entry.contest_id);
        const number = numberMap.get(entry.contest_number_id);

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

        const status =
          contest?.status === "COMPLETED"
            ? "COMPLETED"
            : String(entry.status || "ACTIVE").toUpperCase();

        return {
          id: entry.id,
          reference: entry.ticket_reference,
          purchaseId: entry.purchase_id,
          contest: contest?.title || "Contest",
          contestStatus: contest?.status,
          number: number?.display_number || "—",
          priceMinor: entry.price_paid_minor,
          status,
          date: formatDate(entry.purchased_at),
          drawDate: formatDate(contest?.draw_at),
          prizeMinor: grandPrize?.prize_amount_minor || 0,
        };
      });

      if (!cancelled) {
        setTickets(mappedTickets);
        setLoading(false);
      }
    }

    loadTickets();

    return () => {
      cancelled = true;
    };
  }, []);

  const filteredTickets = useMemo(() => {
    return tickets.filter((ticket) => {
      if (filter === "ALL") return true;
      if (filter === "ACTIVE") {
        return ticket.status === "ACTIVE";
      }
      if (filter === "COMPLETED") {
        return ticket.status === "COMPLETED";
      }
      return true;
    });
  }, [tickets, filter]);

  const activeCount = tickets.filter(
    (ticket) => ticket.status === "ACTIVE"
  ).length;

  const totalPaidMinor = tickets.reduce(
    (sum, ticket) => sum + Number(ticket.priceMinor || 0),
    0
  );

  return (
    <div className="mini-page tickets-page">
      <div className="mini-page-heading">
        <div>
          <span className="mini-eyebrow">YOUR ENTRIES</span>
          <h1>My Tickets</h1>
          <p>Keep track of your lottery numbers.</p>
        </div>
        <div className="mini-heading-icon">🎟️</div>
      </div>

      <div className="mini-ticket-summary">
        <div>
          <span>Total tickets</span>
          <strong>{tickets.length}</strong>
        </div>
        <div>
          <span>Active tickets</span>
          <strong>{activeCount}</strong>
        </div>
      </div>

      <div className="mini-filter-tabs">
        {["ALL", "ACTIVE", "COMPLETED"].map((item) => (
          <button
            key={item}
            type="button"
            className={filter === item ? "active" : ""}
            onClick={() => setFilter(item)}
          >
            {item === "ALL" ? "All tickets" : item}
          </button>
        ))}
      </div>

      {loading && (
        <p className="muted">Loading your tickets...</p>
      )}

      {!loading && !signedIn && (
        <div className="mini-empty-state">
          <span>✈️</span>
          <h3>Connect your Telegram account</h3>
          <p>
            Your tickets will appear here after you sign in through the
            AYEN Telegram Mini App.
          </p>
        </div>
      )}

      {!loading && signedIn && error && (
        <div className="mini-empty-state">
          <span>⚠️</span>
          <h3>Could not load tickets</h3>
          <p>{error}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
          >
            Try again
          </button>
        </div>
      )}

      {!loading && signedIn && !error && (
        <div className="mini-ticket-list">
          {filteredTickets.length > 0 ? (
            filteredTickets.map((ticket) => (
              <div className="mini-ticket-card" key={ticket.id}>
                <div className="mini-ticket-top">
                  <div>
                    <h3>{ticket.contest}</h3>
                    <span>{ticket.date}</span>
                  </div>

                  <span
                    className={`mini-status ${ticket.status.toLowerCase()}`}
                  >
                    {ticket.status}
                  </span>
                </div>

                <div className="mini-ticket-number-area">
                  <span>Your number</span>
                  <div className="mini-number-list">
                    <span>{ticket.number}</span>
                  </div>
                </div>

                <div className="mini-ticket-bottom">
                  <div>
                    <span>Ticket reference</span>
                    <strong>{ticket.reference}</strong>
                  </div>

                  <div className="mini-ticket-price">
                    <span>Paid</span>
                    <strong>{formatETB(ticket.priceMinor)}</strong>
                  </div>
                </div>

                <div className="mini-ticket-prize">
                  <span>Contest prize</span>
                  <strong>{formatETB(ticket.prizeMinor)}</strong>
                </div>

                <div className="mini-ticket-prize">
                  <span>Draw date</span>
                  <strong>{ticket.drawDate}</strong>
                </div>
              </div>
            ))
          ) : (
            <div className="mini-empty-state">
              <span>🎟️</span>
              <h3>No tickets found</h3>
              <p>
                {tickets.length === 0
                  ? "Your purchased tickets will appear here."
                  : "There are no tickets in this category."}
              </p>
            </div>
          )}
        </div>
      )}

      {!loading && signedIn && !error && tickets.length > 0 && (
        <p className="mini-demo-notice">
          Total ticket payments: {formatETB(totalPaidMinor)}
        </p>
      )}
    </div>
  );
}
