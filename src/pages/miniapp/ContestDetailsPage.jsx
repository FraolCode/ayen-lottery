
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
  const [quickPickLoading, setQuickPickLoading] = useState(false);
  const [notice, setNotice] = useState("");

  const [pageRecords, setPageRecords] = useState({});
  const [numbersLoading, setNumbersLoading] = useState(false);
  const [numbersError, setNumbersError] = useState("");
  const [numbersReloadKey, setNumbersReloadKey] = useState(0);

  const [walletBalanceMinor, setWalletBalanceMinor] = useState(null);
  const [walletLoading, setWalletLoading] = useState(true);
  const [walletError, setWalletError] = useState("");
  const [walletAuthRequired, setWalletAuthRequired] = useState(false);
  const [walletReloadKey, setWalletReloadKey] = useState(0);
  const [walletPopupType, setWalletPopupType] = useState("");

  // Purchase state
  const [purchaseConfirmOpen, setPurchaseConfirmOpen] = useState(false);
  const [purchaseLoading, setPurchaseLoading] = useState(false);
  const [purchaseError, setPurchaseError] = useState("");
  const [purchaseResult, setPurchaseResult] = useState(null);
  const [purchaseIdempotencyKey, setPurchaseIdempotencyKey] = useState(null);

  // Load wallet
  useEffect(() => {
    let cancelled = false;

    async function loadWallet() {
      setWalletLoading(true);
      setWalletError("");
      setWalletAuthRequired(false);

      try {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError) throw userError;

        if (!user) {
          const error = new Error("Auth session missing!");
          error.name = "AuthSessionMissingError";
          throw error;
        }

        const { data: wallet, error } = await supabase
          .from("wallets")
          .select("id, balance_minor, currency")
          .eq("profile_id", user.id)
          .maybeSingle();

        if (error) throw error;

        if (!cancelled) {
          setWalletBalanceMinor(Number(wallet?.balance_minor ?? 0));
          setWalletAuthRequired(false);
        }
      } catch (error) {
        console.error("Wallet loading error:", error);

        if (!cancelled) {
          setWalletBalanceMinor(null);
          setWalletError(error.message || "Could not load your wallet.");

          const isAuthError =
            error?.name === "AuthSessionMissingError" ||
            /auth session missing|session missing|not authenticated/i.test(
              error?.message || ""
            );

          setWalletAuthRequired(isAuthError);
        }
      } finally {
        if (!cancelled) setWalletLoading(false);
      }
    }

    loadWallet();

    return () => {
      cancelled = true;
    };
  }, [walletReloadKey]);

  // Load contest
  useEffect(() => {
    let cancelled = false;

    async function loadContest() {
      setLoading(true);
      setLoadError("");
      setContest(null);
      setSelectedNumbers([]);
      setCurrentPage(0);
      setPageRecords({});
      setPurchaseResult(null);
      setPurchaseIdempotencyKey(null);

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
        ticketPriceMinor: Number(data.ticket_price_minor),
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

  const pageStart = numberStart + safePage * NUMBERS_PER_PAGE;

  const pageEnd = Math.min(
    pageStart + NUMBERS_PER_PAGE - 1,
    numberEnd
  );

  const pageNumbers = Array.from(
    { length: Math.max(0, pageEnd - pageStart + 1) },
    (_, index) => pageStart + index
  );

  const totalMinor =
    selectedNumbers.length * (contest?.ticketPriceMinor || 0);

  const total = totalMinor / 100;

  const maxAffordableCount =
    walletBalanceMinor !== null &&
    contest?.ticketPriceMinor > 0
      ? Math.floor(walletBalanceMinor / contest.ticketPriceMinor)
      : 0;

  const remainingAffordableSlots = Math.max(
    0,
    maxAffordableCount - selectedNumbers.length
  );

  const checkWalletAccess = () => {
    if (walletLoading) {
      setNotice("Checking your wallet...");
      return false;
    }

    if (walletAuthRequired) {
      setNotice("");
      setWalletPopupType("login");
      return false;
    }

    if (walletBalanceMinor === null) {
      setNotice(walletError || "Could not access your wallet.");
      return false;
    }

    return true;
  };

  // Any change to the selection starts a new purchase attempt.
  const updateSelection = (updater) => {
    setSelectedNumbers(updater);
    setPurchaseIdempotencyKey(null);
    setPurchaseError("");
    setPurchaseResult(null);
  };

  // Load current page availability
  useEffect(() => {
    if (!contest || contest.status !== "OPEN") return;

    let cancelled = false;

    async function loadPageNumbers() {
      setNumbersLoading(true);
      setNumbersError("");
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
        setNumbersError(error.message);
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
  }, [contest, pageStart, pageEnd, numbersReloadKey]);

  // Select or remove number
  const toggleNumber = (number) => {
    if (selectedNumbers.includes(number)) {
      updateSelection((previous) =>
        previous.filter((item) => item !== number)
      );
      setNotice("");
      return;
    }

    const record = pageRecords[number];

    if (!record || record.status !== "AVAILABLE") {
      setNotice("This number is not available.");
      return;
    }

    if (!checkWalletAccess()) return;

    if (
      contest.ticketPriceMinor <= 0 ||
      (selectedNumbers.length + 1) * contest.ticketPriceMinor >
        walletBalanceMinor
    ) {
      setNotice("");
      setWalletPopupType("insufficient");
      return;
    }

    updateSelection((previous) =>
      [...previous, number].sort((a, b) => a - b)
    );

    setNotice("");
  };

  // Quick Pick
  const quickPick = async () => {
    if (!contest || quickPickLoading) return;
    if (!checkWalletAccess()) return;

    const requestedCount = quickPickCount;

    const count = Math.min(
      requestedCount,
      remainingAffordableSlots
    );

    if (count <= 0) {
      setNotice("");
      setWalletPopupType("insufficient");
      return;
    }

    setQuickPickLoading(true);
    setNotice("Finding available lucky numbers...");

    try {
      const selectedSet = new Set(selectedNumbers);

      let sample = [];
      let seen = 0;
      let lastNumber = numberStart - 1;
      const batchSize = 500;

      while (true) {
        const { data, error } = await supabase
          .from("contest_numbers")
          .select("number_value")
          .eq("contest_id", contest.id)
          .eq("status", "AVAILABLE")
          .gt("number_value", lastNumber)
          .order("number_value", { ascending: true })
          .limit(batchSize);

        if (error) throw error;
        if (!data || data.length === 0) break;

        for (const item of data) {
          const number = Number(item.number_value);
          lastNumber = number;

          if (selectedSet.has(number)) continue;

          seen++;

          if (sample.length < count) {
            sample.push(number);
          } else {
            const random = new Uint32Array(1);
            window.crypto.getRandomValues(random);
            const index = random[0] % seen;

            if (index < count) sample[index] = number;
          }
        }

        if (data.length < batchSize) break;
      }

      if (sample.length === 0) {
        setNotice("No more available numbers to select.");
        return;
      }

      updateSelection((previous) =>
        [...new Set([...previous, ...sample])].sort((a, b) => a - b)
      );

      setNotice(
        `${sample.length} lucky number${sample.length === 1 ? "" : "s"} added.`
      );

      if (sample.length < requestedCount) {
        if (count < requestedCount) {
          setWalletPopupType("insufficient");
        } else {
          setNotice(
            `Only ${sample.length} available number${sample.length === 1 ? "" : "s"} found.`
          );
        }
      } else if (count < requestedCount) {
        setWalletPopupType("insufficient");
      }
    } catch (error) {
      console.error("Quick Pick error:", error);
      setNotice(`Could not find available numbers: ${error.message}`);
    } finally {
      setQuickPickLoading(false);
    }
  };

  // Search for a number
  const addSearchedNumber = async () => {
    const value = numberSearch.trim();

    if (!/^\d+$/.test(value)) {
      setNotice("Please enter a valid number.");
      return;
    }

    const number = Number(value);

    if (number < numberStart || number > numberEnd) {
      setNotice(
        `Choose a number between ${formatNumber(numberStart, numberDigits)} and ${formatNumber(numberEnd, numberDigits)}.`
      );
      return;
    }

    if (selectedNumbers.includes(number)) {
      setNotice(`${formatNumber(number, numberDigits)} is already selected.`);
      return;
    }

    if (!checkWalletAccess()) return;

    if (
      contest.ticketPriceMinor <= 0 ||
      (selectedNumbers.length + 1) * contest.ticketPriceMinor >
        walletBalanceMinor
    ) {
      setNotice("");
      setWalletPopupType("insufficient");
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
      setNotice(`${formatNumber(number, numberDigits)} is not available.`);
      return;
    }

    updateSelection((previous) =>
      [...previous, number].sort((a, b) => a - b)
    );

    setCurrentPage(
      Math.floor((number - numberStart) / NUMBERS_PER_PAGE)
    );

    setNumberSearch("");
    setNotice(`${formatNumber(number, numberDigits)} added to your selection.`);
  };

  const clearSelection = () => {
    updateSelection([]);
    setNotice("Your selection has been cleared.");
  };

  // Open purchase confirmation
  const openPurchaseConfirmation = () => {
    if (selectedNumbers.length === 0) return;
    if (!checkWalletAccess()) return;

    if (totalMinor > walletBalanceMinor) {
      setWalletPopupType("insufficient");
      return;
    }

    setPurchaseError("");
    setPurchaseConfirmOpen(true);
  };

  // Secure wallet purchase through the database function
  const confirmPurchase = async () => {
    if (purchaseLoading || selectedNumbers.length === 0) return;

    setPurchaseLoading(true);
    setPurchaseError("");

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) throw userError;

      if (!user) {
        setPurchaseConfirmOpen(false);
        setWalletPopupType("login");
        return;
      }

      // Create the key once and retain it if this request fails.
      const idempotencyKey =
        purchaseIdempotencyKey || window.crypto.randomUUID();

      if (!purchaseIdempotencyKey) {
        setPurchaseIdempotencyKey(idempotencyKey);
      }

      // Resolve selected display numbers to their database UUIDs.
      const { data: numberRows, error: numberError } = await supabase
        .from("contest_numbers")
        .select("id, number_value, status")
        .eq("contest_id", contest.id)
        .in("number_value", selectedNumbers);

      if (numberError) throw numberError;

      if (!numberRows || numberRows.length !== selectedNumbers.length) {
        throw new Error(
          "Some selected numbers could not be found. Refresh availability and try again."
        );
      }

      const numberIds = numberRows.map((number) => number.id);

      const { data, error } = await supabase.rpc(
        "purchase_contest_numbers",
        {
          p_contest_id: contest.id,
          p_number_ids: numberIds,
          p_idempotency_key: idempotencyKey,
        }
      );

      if (error) {
        const message = error.message || "Purchase failed.";

        if (/insufficient.*balance|wallet.*balance/i.test(message)) {
          setWalletReloadKey((key) => key + 1);
          setPurchaseConfirmOpen(false);
          setWalletPopupType("insufficient");
          return;
        }

        if (/not available|already sold|reserved/i.test(message)) {
          setNumbersReloadKey((key) => key + 1);
        }

        throw error;
      }

      const result = typeof data === "string" ? JSON.parse(data) : data;

      if (!result || !result.purchase_reference) {
        throw new Error("Purchase response was incomplete. Please refresh and check your tickets before trying again.");
      }

      setPurchaseResult(result);
      setWalletBalanceMinor(Number(result.wallet_balance_minor));
      setPurchaseConfirmOpen(false);
      setPurchaseIdempotencyKey(null);
      setSelectedNumbers([]);
      setNotice("");
      setNumbersReloadKey((key) => key + 1);
    } catch (error) {
      console.error("Ticket purchase error:", error);
      setPurchaseError(error.message || "Something went wrong. Please try again.");
    } finally {
      setPurchaseLoading(false);
    }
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

      <section className="details-banner">
        <img
          src={contest.imageUrl || "/images/section/our-jackpot.png"}
          alt="AYEN jackpot"
        />

        <div className="details-banner-content">
          <span className="contest-tag">{contest.title.toUpperCase()}</span>
          <p className="eyebrow">GRAND PRIZE</p>
          <h1>{formatETB(contest.prize)}</h1>
          <p>{contest.title}</p>
        </div>
      </section>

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
            {formatNumber(numberStart, numberDigits)} – {formatNumber(numberEnd, numberDigits)}
          </strong>
        </div>

        <div>
          <span className="details-info-label">TOTAL NUMBERS</span>
          <strong>{totalNumbers.toLocaleString()}</strong>
        </div>
      </section>

      <p className="details-description">{contest.description}</p>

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

            <br />

            <div className="wallet-selection-balance">
              <div>
                <span>Wallet balance</span>
                <strong>
                  {walletLoading
                    ? "Loading..."
                    : walletBalanceMinor === null
                      ? "Unavailable"
                      : formatETB(walletBalanceMinor / 100)}
                </strong>

                {walletError && (
                  <p className="wallet-selection-error">{walletError}</p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setWalletReloadKey((key) => key + 1)}
                disabled={walletLoading}
              >
                {walletLoading ? "Loading..." : "Refresh"}
              </button>
            </div>

            <p className="muted selection-instructions">
              Select available numbers from {formatNumber(numberStart, numberDigits)} to{" "}
              {formatNumber(numberEnd, numberDigits)}.
            </p>

            <div className="number-search">
              <input
                type="text"
                inputMode="numeric"
                maxLength={numberDigits}
                placeholder={`Enter number (${formatNumber(numberStart, numberDigits)}–${formatNumber(numberEnd, numberDigits)})`}
                value={numberSearch}
                onChange={(event) =>
                  setNumberSearch(
                    event.target.value.replace(/\D/g, "").slice(0, numberDigits)
                  )
                }
                onKeyDown={(event) => {
                  if (event.key === "Enter") addSearchedNumber();
                }}
                aria-label="Search for a number"
              />

              <button type="button" onClick={addSearchedNumber}>
                Add
              </button>
            </div>

            <div className="quick-pick-panel">
              <div>
                <strong>✦ Quick Pick</strong>
                <p>Let us choose random available numbers for you.</p>
              </div>

              <div className="quick-pick-actions">
                <select
                  value={quickPickCount}
                  onChange={(event) => setQuickPickCount(Number(event.target.value))}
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
                  disabled={quickPickLoading}
                >
                  {quickPickLoading ? "Picking..." : "Quick Pick"}
                </button>
              </div>
            </div>

            <div className="number-range-heading">
              <div>
                <h3>Available numbers</h3>
                <p>
                  {formatNumber(pageStart, numberDigits)} – {formatNumber(pageEnd, numberDigits)}
                </p>
              </div>

              <span>
                Page {safePage + 1} / {totalPages}
              </span>
            </div>

            {numbersLoading && (
              <p className="muted">Checking number availability...</p>
            )}

            {numbersError ? (
              <div className="empty-contests">
                <h3>Could not load number availability</h3>
                <p>{numbersError}</p>

                <button
                  type="button"
                  className="text-link"
                  onClick={() => setNumbersReloadKey((value) => value + 1)}
                >
                  Try again
                </button>
              </div>
            ) : (
              <>
                <div className="number-grid">
                  {pageNumbers.map((number) => {
                    const record = pageRecords[number];
                    const isSelected = selectedNumbers.includes(number);
                    const status = record?.status;

                    let tileClass = "unavailable";
                    let disabled = true;

                    if (isSelected) {
                      tileClass = "selected";
                      disabled = false;
                    } else if (status === "AVAILABLE") {
                      tileClass = "available";
                      disabled = false;
                    } else if (status === "SOLD") {
                      tileClass = "sold";
                    } else if (status === "RESERVED") {
                      tileClass = "reserved";
                    }

                    return (
                      <button
                        key={number}
                        type="button"
                        className={`number-tile ${tileClass}`}
                        onClick={() => toggleNumber(number)}
                        disabled={numbersLoading || disabled}
                        aria-pressed={isSelected}
                        aria-label={`Number ${formatNumber(number, numberDigits)}: ${isSelected ? "selected" : status || "unavailable"}`}
                        title={isSelected ? "Selected" : status || "Unavailable"}
                      >
                        {formatNumber(number, numberDigits)}
                      </button>
                    );
                  })}
                </div>

                <div className="number-legend">
                  <span><i className="available" /> Available</span>
                  <span><i className="selected" /> Selected</span>
                  <span><i className="reserved" /> Reserved</span>
                  <span><i className="sold" /> Sold</span>
                  <span><i className="unavailable" /> Unavailable</span>
                </div>
              </>
            )}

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

          <section className="selected-numbers-panel">
            <div className="selected-numbers-heading">
              <div>
                <h3>Your selected numbers</h3>
                <p>{selectedNumbers.length} ticket(s)</p>
              </div>

              {selectedNumbers.length > 0 && (
                <button type="button" onClick={clearSelection}>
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
                        Math.floor((number - numberStart) / NUMBERS_PER_PAGE)
                      );

                      updateSelection((previous) =>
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
              disabled={selectedNumbers.length === 0 || purchaseLoading}
              onClick={openPurchaseConfirmation}
            >
              Continue →
            </button>

            <p className="checkout-demo-note">
              Your wallet will only be charged after you confirm your purchase.
            </p>
          </section>
        </>
      )}

      {/* Successful purchase */}
      {purchaseResult && (
        <div className="wallet-limit-overlay">
          <div className="wallet-limit-modal" role="dialog" aria-modal="true">
            <div className="wallet-limit-icon">✓</div>

            <h3>Purchase successful!</h3>

            <p>Your tickets have been purchased successfully.</p>

            <div className="wallet-limit-details">
              <div>
                <span>Purchase reference</span>
                <strong>{purchaseResult.purchase_reference}</strong>
              </div>

              <div>
                <span>Tickets purchased</span>
                <strong>{purchaseResult.display_numbers?.length ?? 0}</strong>
              </div>

              <div>
                <span>Amount paid</span>
                <strong>{formatETB(Number(purchaseResult.total_minor) / 100)}</strong>
              </div>

              <div>
                <span>Remaining balance</span>
                <strong>
                  {formatETB(Number(purchaseResult.wallet_balance_minor) / 100)}
                </strong>
              </div>
            </div>

            {purchaseResult.display_numbers?.length > 0 && (
              <p>
                Numbers: {purchaseResult.display_numbers.join(", ")}
              </p>
            )}

            <button
              type="button"
              className="wallet-limit-close"
              onClick={() => setPurchaseResult(null)}
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Purchase confirmation */}
      {purchaseConfirmOpen && (
        <div
          className="wallet-limit-overlay"
          onClick={() => !purchaseLoading && setPurchaseConfirmOpen(false)}
        >
          <div
            className="wallet-limit-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="purchase-confirm-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="wallet-limit-icon">✓</div>

            <h3 id="purchase-confirm-title">Confirm your purchase</h3>

            <p>
              You are purchasing {selectedNumbers.length} ticket(s) for{" "}
              {contest.title}.
            </p>

            <div className="wallet-limit-details">
              <div>
                <span>Selected numbers</span>
                <strong>
                  {selectedNumbers
                    .map((number) => formatNumber(number, numberDigits))
                    .join(", ")}
                </strong>
              </div>

              <div>
                <span>Ticket price</span>
                <strong>{formatETB(contest.ticketPrice)}</strong>
              </div>

              <div>
                <span>Total to pay</span>
                <strong>{formatETB(total)}</strong>
              </div>

              <div>
                <span>Wallet balance after purchase</span>
                <strong>
                  {formatETB(
                    Math.max(0, walletBalanceMinor - totalMinor) / 100
                  )}
                </strong>
              </div>
            </div>

            {purchaseError && (
              <p className="selection-notice" role="alert">
                {purchaseError}
              </p>
            )}

            <button
              type="button"
              className="wallet-limit-deposit"
              onClick={confirmPurchase}
              disabled={purchaseLoading}
            >
              {purchaseLoading ? "Processing purchase..." : "Confirm Purchase"}
            </button>

            <button
              type="button"
              className="wallet-limit-close"
              disabled={purchaseLoading}
              onClick={() => setPurchaseConfirmOpen(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Wallet popup */}
      {walletPopupType && (
        <div
          className="wallet-limit-overlay"
          onClick={() => setWalletPopupType("")}
        >
          <div
            className="wallet-limit-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="wallet-limit-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="wallet-limit-icon">
              {walletPopupType === "login" ? "!" : "₿"}
            </div>

            {walletPopupType === "login" ? (
              <>
                <h3 id="wallet-limit-title">Login required</h3>

                <p>
                  You need to be logged in to select and purchase lottery
                  tickets. Open AYEN Lottery through Telegram to access your wallet.
                </p>

                <button
                  type="button"
                  className="wallet-limit-close"
                  onClick={() => setWalletPopupType("")}
                >
                  Got it
                </button>
              </>
            ) : (
              <>
                <h3 id="wallet-limit-title">Insufficient wallet balance</h3>

                <p>
                  You don't have enough money in your wallet to purchase these
                  tickets. Deposit money to continue.
                </p>

                <div className="wallet-limit-details">
                  <div>
                    <span>Wallet balance</span>
                    <strong>
                      {walletBalanceMinor === null
                        ? "Unavailable"
                        : formatETB(walletBalanceMinor / 100)}
                    </strong>
                  </div>

                  <div>
                    <span>Ticket price</span>
                    <strong>{formatETB(contest.ticketPrice)}</strong>
                  </div>

                  <div>
                    <span>Maximum affordable tickets</span>
                    <strong>{maxAffordableCount}</strong>
                  </div>
                </div>

                <Link
                  to="/wallet"
                  className="wallet-limit-deposit"
                  onClick={() => setWalletPopupType("")}
                >
                  Deposit money
                </Link>

                <button
                  type="button"
                  className="wallet-limit-close"
                  onClick={() => setWalletPopupType("")}
                >
                  Maybe later
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
