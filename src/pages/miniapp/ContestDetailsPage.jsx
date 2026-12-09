
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "@/lib/supabase";

const NUMBERS_PER_PAGE = 100;

function formatNumber(number, digits) {
  return String(number).padStart(digits, "0");
}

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

export default function ContestDetailsPage() {
  const { contestId } = useParams();

  const [contest, setContest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [selectedNumbers, setSelectedNumbers] = useState([]);
  const [currentPage, setCurrentPage] = useState(0);
  const [numberSearch, setNumberSearch] = useState("");
  const [quickPickCount, setQuickPickCount] = useState(1);
  const [notice, setNotice] = useState("");

  const [pageRecords, setPageRecords] = useState({});
  const [numbersLoading, setNumbersLoading] = useState(false);

  // Load contest information.
  useEffect(() => {
    let cancelled = false;

    async function loadContest() {
      setLoading(true);
      setLoadError("");
      setContest(null);
      setSelectedNumbers([]);
      setCurrentPage(0);
      setPageRecords({});

      const { data, error } = await supabase
        .from("contests")
        .select("*, prize_tiers(*)")
        .eq("id", contestId)
        .maybeSingle();

      if (cancelled) return;

      if (error) {
        setLoadError(error.message);
        setLoading(false);
        return;
      }

      if (!data) {
        setLoadError("Contest not found or is not publicly available.");
        setLoading(false);
        return;
      }

      const prizeTiers = [...(data.prize_tiers || [])].sort(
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

      setContest({
        id: data.id,
        title: data.title,
        slug: data.slug,
        description: data.description || "",
        imageUrl: data.image_url,
        status: data.status,
        numberStart: Number(data.number_start),
        numberEnd: Number(data.number_end),
        numberDigits: Number(data.number_digits),
        ticketPrice: Number(data.ticket_price_minor) / 100,
        prize: Number(grandPrize?.prize_amount_minor || 0) / 100,
        drawDate: formatDate(data.draw_at),
      });

      setLoading(false);
    }

    loadContest();

    return () => {
      cancelled = true;
    };
  }, [contestId]);

  const numberStart = contest?.numberStart ?? 0;
  const numberEnd = contest?.numberEnd ?? 0;
  const numberDigits = contest?.numberDigits ?? 3;

  const totalNumbers = contest
    ? numberEnd - numberStart + 1
    : 0;

  const totalPages = Math.ceil(totalNumbers / NUMBERS_PER_PAGE);

  const safePage = Math.min(
    currentPage,
    Math.max(0, totalPages - 1)
  );

  const pageStart =
    numberStart + safePage * NUMBERS_PER_PAGE;

  const pageEnd = Math.min(
    pageStart + NUMBERS_PER_PAGE - 1,
    numberEnd
  );

  const pageNumbers = Array.from(
    { length: Math.max(0, pageEnd - pageStart + 1) },
    (_, index) => pageStart + index
  );

  const total = selectedNumbers.length * (contest?.ticketPrice || 0);

  // Load availability for the current 100-number page.
  useEffect(() => {
    if (!contest || contest.status !== "OPEN") return;

    let cancelled = false;

    async function loadPageNumbers() {
      setNumbersLoading(true);
      setPageRecords({});

      const { data, error } = await supabase
        .from("contest_numbers")
        .select("number_value, display_number, status")
        .eq("contest_id", contest.id)
        .gte("number_value", pageStart)
        .lte("number_value", pageEnd)
        .order("number_value", { ascending: true });

      if (cancelled) return;

      if (error) {
        setNotice(`Could not load number availability: ${error.message}`);
        setNumbersLoading(false);
        return;
      }

      const records = {};

      (data || []).forEach((record) => {
        records[Number(record.number_value)] = record;
      });

      setPageRecords(records);
      setNumbersLoading(false);
    }

    loadPageNumbers();

    return () => {
      cancelled = true;
    };
  }, [contest, pageStart, pageEnd]);

  const toggleNumber = (number) => {
    const record = pageRecords[number];

    if (!record || record.status !== "AVAILABLE") {
      setNotice("This number is not available.");
      return;
    }

    setNotice("");

    setSelectedNumbers((previous) => {
      if (previous.includes(number)) {
        return previous.filter((item) => item !== number);
      }

      return [...previous, number].sort((a, b) => a - b);
    });
  };

  // Quick Pick uses actual AVAILABLE numbers from Supabase.
  const quickPick = async () => {
    setNotice("Finding available lucky numbers...");

    const { data, error } = await supabase
      .from("contest_numbers")
      .select("number_value")
      .eq("contest_id", contest.id)
      .eq("status", "AVAILABLE")
      .limit(10000);

    if (error) {
      setNotice(`Could not load available numbers: ${error.message}`);
      return;
    }

    const available = (data || [])
      .map((item) => Number(item.number_value))
      .filter((number) => !selectedNumbers.includes(number));

    const count = Math.min(quickPickCount, available.length);

    if (count === 0) {
      setNotice("No more available numbers to select.");
      return;
    }

    const randomValues = new Uint32Array(available.length);
    window.crypto.getRandomValues(randomValues);

    const shuffled = available
      .map((number, index) => ({
        number,
        sort: randomValues[index],
      }))
      .sort((a, b) => a.sort - b.sort)
      .slice(0, count)
      .map((item) => item.number);

    setSelectedNumbers((previous) =>
      [...previous, ...shuffled].sort((a, b) => a - b)
    );

    setNotice(
      `${count} lucky number${count === 1 ? "" : "s"} added.`
    );
  };

  // Search and verify the requested number in the database.
  const addSearchedNumber = async () => {
    const value = numberSearch.trim();

    if (!/^\d+$/.test(value)) {
      setNotice("Please enter a valid number.");
      return;
    }

    const number = Number(value);

    if (number < numberStart || number > numberEnd) {
      setNotice(
        `Choose a number between ${formatNumber(
          numberStart,
          numberDigits
        )} and ${formatNumber(numberEnd, numberDigits)}.`
      );
      return;
    }

    if (selectedNumbers.includes(number)) {
      setNotice(
        `${formatNumber(number, numberDigits)} is already selected.`
      );
      return;
    }

    setNotice("Checking number availability...");

    const { data, error } = await supabase
      .from("contest_numbers")
      .select("number_value, status")
      .eq("contest_id", contest.id)
      .eq("number_value", number)
      .maybeSingle();

    if (error) {
      setNotice(`Could not check number: ${error.message}`);
      return;
    }

    if (!data || data.status !== "AVAILABLE") {
      setNotice(
        `${formatNumber(number, numberDigits)} is not available.`
      );
      return;
    }

    setSelectedNumbers((previous) =>
      [...previous, number].sort((a, b) => a - b)
    );

    setCurrentPage(
      Math.floor((number - numberStart) / NUMBERS_PER_PAGE)
    );

    setNumberSearch("");
    setNotice(
      `${formatNumber(number, numberDigits)} added to your selection.`
    );
  };

  const clearSelection = () => {
    setSelectedNumbers([]);
    setNotice("Your selection has been cleared.");
  };

  if (loading) {
    return (
      <div className="contest-not-found">
        <p className="muted">Loading contest...</p>
      </div>
    );
  }

  if (loadError || !contest) {
    return (
      <div className="contest-not-found">
        <span>✦</span>
        <h2>Contest not found</h2>
        <p>{loadError || "This contest may no longer be available."}</p>
        <Link to="/contests" className="primary-button">
          Browse contests
        </Link>
      </div>
    );
  }

  return (
    <div className="contest-details-page">
      <Link to="/contests" className="back-link">
        ← Back to contests
      </Link>

      {/* Contest banner */}
      <section className="details-banner">
        <img
          src={contest.imageUrl || "/images/section/our-jackpot.png"}
          alt="AYEN jackpot"
        />

        <div className="details-banner-content">
          <span className="contest-tag">
            {contest.title.toUpperCase()}
          </span>
          <p className="eyebrow">GRAND PRIZE</p>
          <h1>{formatETB(contest.prize)}</h1>
          <p>{contest.title}</p>
        </div>
      </section>

      {/* Contest information */}
      <section className="details-info">
        <div>
          <span className="details-info-label">TICKET PRICE</span>
          <strong>{formatETB(contest.ticketPrice)}</strong>
        </div>

        <div>
          <span className="details-info-label">DRAW DATE</span>
          <strong>{contest.drawDate}</strong>
        </div>

        <div>
          <span className="details-info-label">NUMBER RANGE</span>
          <strong>
            {formatNumber(numberStart, numberDigits)} –{" "}
            {formatNumber(numberEnd, numberDigits)}
          </strong>
        </div>

        <div>
          <span className="details-info-label">TOTAL NUMBERS</span>
          <strong>{totalNumbers.toLocaleString()}</strong>
        </div>
      </section>

      <p className="details-description">
        {contest.description}
      </p>

      {contest.status !== "OPEN" ? (
        <div className="selection-unavailable">
          <h3>
            {contest.status === "SCHEDULED"
              ? "This contest is coming soon."
              : "This contest is not currently open."}
          </h3>
          <p>Number selection is currently unavailable.</p>
          <Link to="/contests" className="primary-button">
            Browse contests
          </Link>
        </div>
      ) : (
        <>
          <section className="number-selection-section">
            <div className="selection-heading">
              <div>
                <p className="eyebrow">YOUR CHANCE TO WIN</p>
                <h2>Choose your numbers</h2>
              </div>

              <span className="selected-counter">
                {selectedNumbers.length} selected
              </span>
            </div>

            <p className="muted selection-instructions">
              Select available numbers from{" "}
              {formatNumber(numberStart, numberDigits)} to{" "}
              {formatNumber(numberEnd, numberDigits)}.
            </p>

            {/* Search */}
            <div className="number-search">
              <input
                type="text"
                inputMode="numeric"
                maxLength={numberDigits}
                placeholder={`Enter number (${formatNumber(
                  numberStart,
                  numberDigits
                )}–${formatNumber(numberEnd, numberDigits)})`}
                value={numberSearch}
                onChange={(event) =>
                  setNumberSearch(
                    event.target.value
                      .replace(/\D/g, "")
                      .slice(0, numberDigits)
                  )
                }
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    addSearchedNumber();
                  }
                }}
                aria-label="Search for a number"
              />

              <button
                type="button"
                onClick={addSearchedNumber}
              >
                Add
              </button>
            </div>

            {/* Quick Pick */}
            <div className="quick-pick-panel">
              <div>
                <strong>✦ Quick Pick</strong>
                <p>Let us choose random available numbers for you.</p>
              </div>

              <div className="quick-pick-actions">
                <select
                  value={quickPickCount}
                  onChange={(event) =>
                    setQuickPickCount(Number(event.target.value))
                  }
                  aria-label="Number of Quick Pick numbers"
                >
                  {Array.from(
                    {
                      length: Math.min(
                        10,
                        Math.max(1, totalNumbers - selectedNumbers.length)
                      ),
                    },
                    (_, index) => index + 1
                  ).map((count) => (
                    <option value={count} key={count}>
                      {count}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={quickPick}
                >
                  Quick Pick
                </button>
              </div>
            </div>

            {/* Number grid heading */}
            <div className="number-range-heading">
              <div>
                <h3>Available numbers</h3>
                <p>
                  {formatNumber(pageStart, numberDigits)} –{" "}
                  {formatNumber(pageEnd, numberDigits)}
                </p>
              </div>

              <span>
                Page {safePage + 1} / {totalPages}
              </span>
            </div>

            {numbersLoading && (
              <p className="muted">Checking number availability...</p>
            )}

            {/* Number grid */}
            <div className="number-grid">
              {pageNumbers.map((number) => {
                const record = pageRecords[number];
                const isSelected = selectedNumbers.includes(number);
                const isAvailable = record?.status === "AVAILABLE";

                return (
                  <button
                    key={number}
                    type="button"
                    className={`number-tile ${
                      isSelected ? "selected" : ""
                    }`}
                    onClick={() => toggleNumber(number)}
                    disabled={numbersLoading || !isAvailable}
                    aria-pressed={isSelected}
                    aria-label={`Number ${formatNumber(
                      number,
                      numberDigits
                    )}, ${
                      isSelected
                        ? "selected"
                        : isAvailable
                        ? "available"
                        : record?.status?.toLowerCase() || "unavailable"
                    }`}
                    title={
                      isAvailable
                        ? "Available"
                        : record?.status || "Unavailable"
                    }
                  >
                    {formatNumber(number, numberDigits)}
                  </button>
                );
              })}
            </div>

            {/* Pagination */}
            <div className="number-pagination">
              <button
                type="button"
                disabled={safePage === 0}
                onClick={() => setCurrentPage((page) => page - 1)}
              >
                ← Previous
              </button>

              <span className="pagination-current">
                {safePage + 1} / {totalPages}
              </span>

              <button
                type="button"
                disabled={safePage === totalPages - 1}
                onClick={() => setCurrentPage((page) => page + 1)}
              >
                Next →
              </button>
            </div>
          </section>

          {/* Selected numbers */}
          <section className="selected-numbers-panel">
            <div className="selected-numbers-heading">
              <div>
                <h3>Your selected numbers</h3>
                <p>{selectedNumbers.length} ticket(s)</p>
              </div>

              {selectedNumbers.length > 0 && (
                <button
                  type="button"
                  onClick={clearSelection}
                >
                  Clear all
                </button>
              )}
            </div>

            {selectedNumbers.length === 0 ? (
              <p className="empty-selection">
                Your selected numbers will appear here.
              </p>
            ) : (
              <div className="selected-number-list">
                {selectedNumbers.map((number) => (
                  <button
                    key={number}
                    type="button"
                    className="selected-number-chip"
                    onClick={() => {
                      setCurrentPage(
                        Math.floor(
                          (number - numberStart) / NUMBERS_PER_PAGE
                        )
                      );
                      setSelectedNumbers((previous) =>
                        previous.filter((item) => item !== number)
                      );
                    }}
                  >
                    {formatNumber(number, numberDigits)}
                    <span>×</span>
                  </button>
                ))}
              </div>
            )}

            {notice && (
              <p className="selection-notice" role="status">
                {notice}
              </p>
            )}

            <div className="selection-total">
              <div>
                <span>Ticket price</span>
                <strong>{formatETB(contest.ticketPrice)}</strong>
              </div>

              <div>
                <span>Number of tickets</span>
                <strong>{selectedNumbers.length}</strong>
              </div>

              <div className="selection-grand-total">
                <span>Total amount</span>
                <strong>{formatETB(total)}</strong>
              </div>
            </div>

            <button
              type="button"
              className="primary-button selection-checkout-button"
              disabled={selectedNumbers.length === 0}
              onClick={() =>
                setNotice(
                  "Your selection is ready. Checkout will be enabled after the reservation and payment system is connected."
                )
              }
            >
              Continue to checkout →
            </button>

            <p className="checkout-demo-note">
              Demo only: numbers are not reserved or purchased yet.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
