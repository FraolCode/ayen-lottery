
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

const TELEBIRR_NAME = "Fraol";
const TELEBIRR_NUMBER = "0913357402";
const RECEIPT_BUCKET = "wallet-deposit-receipts";

function formatETB(minorUnits) {
  return `${(Number(minorUnits || 0) / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ETB`;
}

function formatDate(date) {
  if (!date) return "Date unavailable";

  return new Date(date).toLocaleString("en-ET", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Addis_Ababa",
  });
}

function transactionTitle(transaction) {
  if (transaction.description) return transaction.description;

  const titles = {
    DEPOSIT: "Wallet deposit",
    TICKET_PURCHASE: "Ticket purchase",
    REFUND: "Purchase refund",
    WITHDRAWAL: "Wallet withdrawal",
    PRIZE_CREDIT: "Prize received",
    ADJUSTMENT: "Wallet adjustment",
  };

  return titles[transaction.type] || "Wallet transaction";
}

function statusLabel(status) {
  const labels = {
    COMPLETED: "Completed",
    PENDING: "Pending",
    FAILED: "Failed",
    REVERSED: "Reversed",
    SUBMITTED: "Proof submitted",
    UNDER_REVIEW: "Under review",
    APPROVED: "Approved",
    REJECTED: "Rejected",
    EXPIRED: "Expired",
  };

  return labels[status] || status || "Unknown";
}

function formatCountdown(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;

  return `${String(minutes).padStart(2, "0")}:${String(
    remainingSeconds
  ).padStart(2, "0")}`;
}

export default function WalletPage() {
  const [balanceMinor, setBalanceMinor] = useState(0);
  const [currency, setCurrency] = useState("ETB");
  const [transactions, setTransactions] = useState([]);
  const [depositRequests, setDepositRequests] = useState([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [showDeposit, setShowDeposit] = useState(false);
  const [depositStep, setDepositStep] = useState("amount");
  const [depositAmount, setDepositAmount] = useState("");
  const [activeDeposit, setActiveDeposit] = useState(null);
  const [transactionReference, setTransactionReference] = useState("");
  const [receiptFile, setReceiptFile] = useState(null);
  const [depositLoading, setDepositLoading] = useState(false);
  const [depositError, setDepositError] = useState("");
  const [depositSuccess, setDepositSuccess] = useState("");
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  const refreshWallet = useCallback(() => {
    setReloadKey((current) => current + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadWallet() {
      setLoading(true);
      setRefreshing(reloadKey > 0);
      setError("");

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (cancelled) return;
        if (authError) throw authError;

        if (!user) {
          setSignedIn(false);
          setBalanceMinor(0);
          setTransactions([]);
          setDepositRequests([]);
          return;
        }

        setSignedIn(true);

        const { data: wallet, error: walletError } = await supabase
          .from("wallets")
          .select("id, balance_minor, currency")
          .eq("profile_id", user.id)
          .maybeSingle();

        if (cancelled) return;
        if (walletError) throw walletError;

        if (wallet) {
          setBalanceMinor(Number(wallet.balance_minor || 0));
          setCurrency(wallet.currency || "ETB");

          const { data: transactionData, error: transactionError } =
            await supabase
              .from("wallet_transactions")
              .select(
                "id, type, direction, amount_minor, balance_after_minor, reference, description, status, created_at"
              )
              .eq("wallet_id", wallet.id)
              .eq("profile_id", user.id)
              .order("created_at", { ascending: false })
              .limit(30);

          if (cancelled) return;
          if (transactionError) throw transactionError;

          setTransactions(transactionData || []);
        } else {
          setBalanceMinor(0);
          setCurrency("ETB");
          setTransactions([]);
        }

        const { data: requests, error: requestsError } = await supabase
          .from("wallet_deposit_requests")
          .select(
            "id, amount_minor, status, provider_reference, expires_at, created_at, rejection_reason"
          )
          .eq("profile_id", user.id)
          .order("created_at", { ascending: false })
          .limit(10);

        if (cancelled) return;
        if (requestsError) throw requestsError;

        setDepositRequests(requests || []);

        const resumable = (requests || []).find((request) =>
          ["PENDING", "SUBMITTED", "UNDER_REVIEW"].includes(request.status)
        );

        if (resumable) {
          setActiveDeposit(resumable);
          setShowDeposit(true);
          setDepositStep(
            resumable.status === "PENDING" ? "instructions" : "submitted"
          );
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Something went wrong.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }

    loadWallet();

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  // Countdown for the active deposit request.
  useEffect(() => {
    if (!activeDeposit || activeDeposit.status !== "PENDING") {
      setRemainingSeconds(0);
      return;
    }

    function updateCountdown() {
      const remaining = Math.max(
        0,
        Math.floor(
          (new Date(activeDeposit.expires_at).getTime() - Date.now()) / 1000
        )
      );

      setRemainingSeconds(remaining);
    }

    updateCountdown();

    const interval = setInterval(updateCountdown, 1000);

    return () => clearInterval(interval);
  }, [activeDeposit]);

  async function createDepositRequest(event) {
    event.preventDefault();
    setDepositError("");
    setDepositSuccess("");

    const amount = Number(depositAmount);

    if (
      !Number.isFinite(amount) ||
      !/^\d+(\.\d{1,2})?$/.test(depositAmount.trim()) ||
      amount < 50 ||
      amount > 10000
    ) {
      setDepositError("Enter an amount between 50 and 10,000 ETB.");
      return;
    }

    const amountMinor = Math.round(amount * 100);

    setDepositLoading(true);

    try {
      const { data, error: rpcError } = await supabase.rpc(
        "create_wallet_deposit_request",
        {
          p_amount_minor: amountMinor,
        }
      );

      if (rpcError) throw rpcError;
      if (!data?.success || !data?.request_id) {
        throw new Error("Could not create your deposit request.");
      }

      const request = {
        id: data.request_id,
        amount_minor: data.amount_minor,
        status: data.status,
        expires_at: data.expires_at,
        created_at: new Date().toISOString(),
      };

      setActiveDeposit(request);
      setDepositStep("instructions");
      setDepositAmount("");
      setTransactionReference("");
      setReceiptFile(null);

      refreshWallet();
    } catch (err) {
      setDepositError(err.message || "Could not create deposit request.");
    } finally {
      setDepositLoading(false);
    }
  }

  async function submitDepositProof(event) {
    event.preventDefault();
    setDepositError("");
    setDepositSuccess("");

    if (!activeDeposit) return;

    const reference = transactionReference.trim();

    if (!reference && !receiptFile) {
      setDepositError("Enter a transaction reference or upload a receipt.");
      return;
    }

    if (receiptFile) {
      const allowedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp",
        "application/pdf",
      ];

      if (!allowedTypes.includes(receiptFile.type)) {
        setDepositError("Upload a JPG, PNG, WEBP, or PDF receipt.");
        return;
      }

      if (receiptFile.size > 5 * 1024 * 1024) {
        setDepositError("Your receipt must be smaller than 5 MB.");
        return;
      }
    }

    setDepositLoading(true);

    let uploadedPath = null;

    try {
      let receiptPath = null;

      if (receiptFile) {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError) throw authError;
        if (!user) throw new Error("Please sign in again.");

        const extension = {
          "image/jpeg": "jpg",
          "image/png": "png",
          "image/webp": "webp",
          "application/pdf": "pdf",
        }[receiptFile.type];

        uploadedPath = `${user.id}/${activeDeposit.id}/${Date.now()}.${extension}`;

        const { error: uploadError } = await supabase.storage
          .from(RECEIPT_BUCKET)
          .upload(uploadedPath, receiptFile, {
            contentType: receiptFile.type,
            upsert: false,
          });

        if (uploadError) throw uploadError;

        receiptPath = uploadedPath;
      }

      const { data, error: rpcError } = await supabase.rpc(
        "submit_wallet_deposit_proof",
        {
          p_request_id: activeDeposit.id,
          p_provider_reference: reference || null,
          p_receipt_path: receiptPath,
        }
      );

      if (rpcError) throw rpcError;

      if (!data?.success) {
        throw new Error(data?.message || "Could not submit payment proof.");
      }

      setActiveDeposit((current) => ({
        ...current,
        status: "SUBMITTED",
        provider_reference: reference || null,
      }));

      setDepositStep("submitted");
      setDepositSuccess("Your payment proof was submitted successfully.");
      setTransactionReference("");
      setReceiptFile(null);

      refreshWallet();
    } catch (err) {
      if (uploadedPath) {
        await supabase.storage
          .from(RECEIPT_BUCKET)
          .remove([uploadedPath]);
      }

      setDepositError(err.message || "Could not submit payment proof.");
    } finally {
      setDepositLoading(false);
    }
  }

  function closeDeposit() {
    setShowDeposit(false);
    setDepositError("");
    setDepositSuccess("");
  }

  function startNewDeposit() {
    setActiveDeposit(null);
    setDepositStep("amount");
    setDepositAmount("");
    setTransactionReference("");
    setReceiptFile(null);
    setDepositError("");
    setDepositSuccess("");
    setShowDeposit(true);
  }

  const pendingRequest =
    activeDeposit?.status === "PENDING" &&
    remainingSeconds > 0;

  return (
    <div className="mini-page wallet-page">
      <div className="mini-page-heading">
        <div>
          <span className="mini-eyebrow">YOUR MONEY</span>
          <h1>My Wallet</h1>
          <p>Manage your AYEN wallet.</p>
        </div>

        <div className="mini-heading-icon">Wallet</div>
      </div>

      <div className="mini-wallet-card">
        <div className="mini-wallet-card-top">
          <span>AVAILABLE BALANCE</span>
          <span className="mini-wallet-symbol">{currency}</span>
        </div>

        <div className="mini-wallet-balance">
          {loading ? "..." : formatETB(balanceMinor)}
        </div>

        <div className="mini-wallet-card-bottom">
          <span>AYEN LOTTERY WALLET</span>
          <span>ETB</span>
        </div>
      </div>

      <div className="mini-wallet-actions">
        <button
          type="button"
          onClick={() => {
            if (activeDeposit && ["PENDING", "SUBMITTED", "UNDER_REVIEW"].includes(activeDeposit.status)) {
              setShowDeposit(true);
            } else {
              startNewDeposit();
            }
          }}
        >
          <span>+</span>
          Deposit
        </button>

        <button type="button" disabled title="Coming soon">
          <span>-</span>
          Withdraw
        </button>
      </div>

      {showDeposit && (
        <div className="mini-deposit-panel">
          <div className="mini-deposit-heading">
            <div>
              <span className="mini-eyebrow">TELEBIRR</span>
              <h2>Deposit money</h2>
            </div>

            <button
              type="button"
              className="mini-deposit-close"
              onClick={closeDeposit}
              aria-label="Close deposit"
            >
              ×
            </button>
          </div>

          {depositError && (
            <div className="mini-deposit-message error">
              {depositError}
            </div>
          )}

          {depositSuccess && (
            <div className="mini-deposit-message success">
              {depositSuccess}
            </div>
          )}

          {depositStep === "amount" && (
            <form onSubmit={createDepositRequest}>
              <p className="mini-deposit-description">
                Choose how much money you want to add to your AYEN wallet.
              </p>

              <label className="mini-deposit-label">
                Deposit amount (ETB)
              </label>

              <input
                type="number"
                min="50"
                max="10000"
                step="0.01"
                value={depositAmount}
                onChange={(event) => setDepositAmount(event.target.value)}
                placeholder="Example: 500"
                required
              />

              <div className="mini-deposit-limits">
                Minimum: 50 ETB · Maximum: 10,000 ETB
              </div>

              <button
                type="submit"
                className="mini-deposit-primary"
                disabled={depositLoading}
              >
                {depositLoading ? "Creating request..." : "Continue"}
              </button>
            </form>
          )}

          {depositStep === "instructions" && activeDeposit && (
            <div>
              <div className="mini-deposit-amount">
                {formatETB(activeDeposit.amount_minor)}
              </div>

              <p className="mini-deposit-description">
                Send exactly this amount using Telebirr to the account below.
              </p>

              <div className="mini-telebirr-details">
                <div>
                  <span>Account name</span>
                  <strong>{TELEBIRR_NAME}</strong>
                </div>

                <div>
                  <span>Telebirr number</span>
                  <strong>{TELEBIRR_NUMBER}</strong>
                </div>

                <div>
                  <span>Amount to send</span>
                  <strong>{formatETB(activeDeposit.amount_minor)}</strong>
                </div>
              </div>

              <button
                type="button"
                className="mini-deposit-copy"
                onClick={() => {
                  navigator.clipboard?.writeText(TELEBIRR_NUMBER);
                }}
              >
                Copy Telebirr number
              </button>

              <div className={`mini-deposit-countdown ${
                pendingRequest ? "" : "expired"
              }`}>
                <span>
                  {pendingRequest ? "TIME REMAINING" : "REQUEST EXPIRED"}
                </span>
                <strong>
                  {pendingRequest ? formatCountdown(remainingSeconds) : "00:00"}
                </strong>
              </div>

              {pendingRequest ? (
                <form onSubmit={submitDepositProof}>
                  <p className="mini-deposit-description">
                    After making the transfer, submit your transaction
                    reference or upload your payment receipt.
                  </p>

                  <label className="mini-deposit-label">
                    Telebirr transaction reference
                  </label>

                  <input
                    type="text"
                    value={transactionReference}
                    onChange={(event) =>
                      setTransactionReference(event.target.value)
                    }
                    placeholder="Enter transaction reference"
                  />

                  <label className="mini-deposit-label">
                    Payment receipt (optional)
                  </label>

                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    onChange={(event) =>
                      setReceiptFile(event.target.files?.[0] || null)
                    }
                  />

                  {receiptFile && (
                    <p className="mini-deposit-file-name">
                      Selected: {receiptFile.name}
                    </p>
                  )}

                  <button
                    type="submit"
                    className="mini-deposit-primary"
                    disabled={depositLoading}
                  >
                    {depositLoading ? "Submitting proof..." : "I have paid"}
                  </button>
                </form>
              ) : (
                <div className="mini-deposit-message error">
                  This request has expired. Create a new deposit request
                  if you still want to make a payment.
                  <button
                    type="button"
                    className="mini-deposit-primary"
                    onClick={startNewDeposit}
                  >
                    Create new request
                  </button>
                </div>
              )}
            </div>
          )}

          {depositStep === "submitted" && activeDeposit && (
            <div className="mini-deposit-submitted">
              <div className="mini-deposit-check">✓</div>
              <h3>Proof submitted</h3>
              <p>
                Your deposit request for{" "}
                <strong>{formatETB(activeDeposit.amount_minor)}</strong>{" "}
                has been submitted.
              </p>
              <p>
                We will verify your Telebirr transfer manually. Your wallet
                will only be credited after approval.
              </p>

              <div className="mini-deposit-status">
                Status: {statusLabel(activeDeposit.status)}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mini-section-heading mini-wallet-history-heading">
        <div>
          <h2>Recent transactions</h2>
          <p>Your latest 30 wallet transactions</p>
        </div>

        <button
          type="button"
          className="mini-wallet-refresh"
          onClick={refreshWallet}
          disabled={loading || refreshing}
        >
          {refreshing ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      {loading && <p className="muted">Loading your wallet...</p>}

      {!loading && !signedIn && (
        <div className="mini-empty-state">
          <span>!</span>
          <h3>Connect your Telegram account</h3>
          <p>
            Sign in through the AYEN Telegram Mini App to view your wallet.
          </p>
        </div>
      )}

      {!loading && signedIn && error && (
        <div className="mini-empty-state">
          <span>!</span>
          <h3>Could not load wallet</h3>
          <p>{error}</p>
          <button type="button" onClick={refreshWallet}>
            Try again
          </button>
        </div>
      )}

      {!loading && signedIn && !error && (
        <>
          {depositRequests.length > 0 && (
            <div className="mini-deposit-history">
              <h3>Deposit requests</h3>

              {depositRequests.map((request) => (
                <div className="mini-deposit-history-item" key={request.id}>
                  <div>
                    <strong>{formatETB(request.amount_minor)}</strong>
                    <span>{formatDate(request.created_at)}</span>
                    {request.rejection_reason && (
                      <span className="mini-deposit-rejection">
                        Reason: {request.rejection_reason}
                      </span>
                    )}
                  </div>

                  <span className={`mini-deposit-status-badge ${
                    String(request.status).toLowerCase()
                  }`}>
                    {statusLabel(request.status)}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="mini-transaction-list">
            {transactions.length > 0 ? (
              transactions.map((transaction) => {
                const isCredit = transaction.direction === "CREDIT";

                return (
                  <div className="mini-transaction" key={transaction.id}>
                    <div
                      className={`mini-transaction-icon ${
                        isCredit ? "credit" : "debit"
                      }`}
                    >
                      {isCredit ? "+" : "-"}
                    </div>

                    <div className="mini-transaction-info">
                      <strong>{transactionTitle(transaction)}</strong>
                      <span>{formatDate(transaction.created_at)}</span>
                      <span className={`mini-transaction-status ${
                        String(transaction.status).toLowerCase()
                      }`}>
                        {statusLabel(transaction.status)}
                      </span>
                    </div>

                    <div className="mini-transaction-amount">
                      <strong className={isCredit ? "credit" : "debit"}>
                        {isCredit ? "+" : "-"}
                        {formatETB(transaction.amount_minor)}
                      </strong>

                      {transaction.balance_after_minor !== null &&
                        transaction.balance_after_minor !== undefined && (
                          <span>
                            Balance: {formatETB(
                              transaction.balance_after_minor
                            )}
                          </span>
                        )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="mini-empty-state">
                <span>Wallet</span>
                <h3>No transactions yet</h3>
                <p>
                  Your deposits, purchases, refunds, and prizes will appear here.
                </p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
