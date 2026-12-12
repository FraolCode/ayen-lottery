import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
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

export default function ResultsPage() {
  const [draws, setDraws] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const loadResults = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      // Only completed draws are visible to customers.
      const { data: drawRows, error: drawsError } = await supabase
        .from("draws")
        .select(
          "id, contest_id, draw_reference, status, scheduled_at, completed_at"
        )
        .eq("status", "COMPLETED")
        .order("completed_at", { ascending: false });

      if (drawsError) throw drawsError;

      if (!drawRows?.length) {
        setDraws([]);
        return;
      }

      const drawIds = drawRows.map((draw) => draw.id);
      const contestIds = [...new Set(drawRows.map((draw) => draw.contest_id))];

      const [
        { data: contestRows, error: contestsError },
        { data: resultRows, error: resultsError },
      ] = await Promise.all([
        supabase
          .from("contests")
          .select("id, title, currency")
          .in("id", contestIds),

        supabase
          .from("draw_results")
          .select(
            "id, draw_id, prize_tier_id, contest_number_id, winning_position"
          )
          .in("draw_id", drawIds)
          .order("winning_position", { ascending: true }),
      ]);

      if (contestsError) throw contestsError;
      if (resultsError) throw resultsError;

      const prizeTierIds = [
        ...new Set((resultRows || []).map((result) => result.prize_tier_id)),
      ];

      const numberIds = [
        ...new Set(
          (resultRows || []).map((result) => result.contest_number_id)
        ),
      ];

      const [
        { data: prizeRows, error: prizesError },
        { data: numberRows, error: numbersError },
      ] = await Promise.all([
        prizeTierIds.length
          ? supabase
              .from("prize_tiers")
              .select("id, name, prize_amount_minor")
              .in("id", prizeTierIds)
          : Promise.resolve({ data: [], error: null }),

        numberIds.length
          ? supabase
              .from("contest_numbers")
              .select("id, display_number")
              .in("id", numberIds)
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (prizesError) throw prizesError;
      if (numbersError) throw numbersError;

      const contestMap = new Map(
        (contestRows || []).map((contest) => [contest.id, contest])
      );

      const prizeMap = new Map(
        (prizeRows || []).map((prize) => [prize.id, prize])
      );

      const numberMap = new Map(
        (numberRows || []).map((number) => [number.id, number])
      );

      const resultsByDraw = new Map();

      (resultRows || []).forEach((result) => {
        if (!resultsByDraw.has(result.draw_id)) {
          resultsByDraw.set(result.draw_id, []);
        }

        const prize = prizeMap.get(result.prize_tier_id);
        const number = numberMap.get(result.contest_number_id);

        resultsByDraw.get(result.draw_id).push({
          id: result.id,
          position: result.winning_position,
          prizeName: prize?.name || "Prize",
          prizeAmount: prize?.prize_amount_minor || 0,
          number: number?.display_number || "Unavailable",
        });
      });

      const mappedDraws = drawRows.map((draw) => ({
        id: draw.id,
        reference: draw.draw_reference || "Draw",
        contest: contestMap.get(draw.contest_id)?.title || "Contest",
        currency: contestMap.get(draw.contest_id)?.currency || "ETB",
        date: formatDate(draw.completed_at || draw.scheduled_at),
        results: resultsByDraw.get(draw.id) || [],
      }));

      setDraws(mappedDraws);
    } catch (err) {
      setError(err.message || "Could not load draw results.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadResults();
  }, [loadResults]);

  function refreshResults() {
    if (loading || refreshing) return;

    setRefreshing(true);
    loadResults();
  }

  return (
    <div className="mini-page results-page">
      <div className="mini-page-heading">
        <div>
          <span className="mini-eyebrow">OFFICIAL DRAW RECORDS</span>
          <h1>Results</h1>
          <p>Check the winning numbers from completed draws.</p>
        </div>

        <button
          type="button"
          className={`mini-ticket-refresh ${refreshing ? "spinning" : ""}`}
          onClick={refreshResults}
          disabled={loading || refreshing}
          aria-label="Refresh results"
        >
          ↻
        </button>
      </div>

      <div className="results-info-banner">
        <span className="results-info-icon">✦</span>
        <div>
          <strong>Official AYEN results</strong>
          <p>
            Winning numbers are published here after a draw has been completed
            and its results recorded.
          </p>
        </div>
      </div>

      {loading && (
        <div className="mini-empty-state">
          <span>◌</span>
          <h3>Loading results</h3>
          <p>Please wait while we retrieve completed draws.</p>
        </div>
      )}

      {!loading && error && (
        <div className="mini-empty-state">
          <span>⚠</span>
          <h3>Could not load results</h3>
          <p>{error}</p>
          <button type="button" onClick={refreshResults}>
            Try again
          </button>
        </div>
      )}

      {!loading && !error && draws.length === 0 && (
        <div className="mini-empty-state results-empty">
          <div className="results-empty-icon">🏆</div>
          <h3>No results yet</h3>
          <p>
            There are no completed draws available right now. Once an official
            draw is completed, its winning numbers will appear here.
          </p>
          <Link to="/contests" className="results-contests-link">
            Explore contests <span>→</span>
          </Link>
        </div>
      )}

      {!loading && !error && draws.length > 0 && (
        <div className="results-list">
          {draws.map((draw) => (
            <article className="results-card" key={draw.id}>
              <div className="results-card-heading">
                <div>
                  <span className="results-completed-label">
                    <i /> DRAW COMPLETED
                  </span>
                  <h2>{draw.contest}</h2>
                  <p>{draw.reference}</p>
                </div>

                <span className="results-trophy">🏆</span>
              </div>

              <div className="results-card-date">
                <span>Draw date</span>
                <strong>{draw.date}</strong>
              </div>

              {draw.results.length > 0 ? (
                <div className="results-winning-list">
                  {draw.results.map((result) => (
                    <div className="results-winning-item" key={result.id}>
                      <div className="results-winning-top">
                        <div>
                          <span className="results-prize-label">
                            {result.prizeName}
                          </span>
                          <strong className="results-prize-amount">
                            {formatETB(result.prizeAmount)}
                          </strong>
                        </div>

                        <span className="results-position">
                          #{result.position}
                        </span>
                      </div>

                      <div className="results-winning-number">
                        <span>WINNING NUMBER</span>
                        <strong>{result.number}</strong>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="results-no-winners">
                  Results have not been recorded for this draw yet.
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
