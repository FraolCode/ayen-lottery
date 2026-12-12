import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";

const TELEBIRR_NAME = "Fraol";
const TELEBIRR_NUMBER = "0913357402";
const RECEIPT_BUCKET = "wallet-deposit-receipts";
const QUICK_DEPOSIT_AMOUNTS = [50, 100, 500, 1000];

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

function statusLabel(status) {
  const labels = {
    COMPLETED: "Completed",
    PENDING: "Pending",
    PROCESSING: "Processing",
    FAILED: "Failed",
    REVERSED: "Reversed",
    SUBMITTED: "Proof submitted",
    UNDER_REVIEW: "Under review",
    APPROVED: "Approved",
    REJECTED: "Rejected",
    EXPIRED: "Expired",
    CANCELLED: "Cancelled",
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

function calculateWithdrawal(amount) {
  const amountMinor = Math.round(Number(amount || 0) * 100);
  const feeMinor = Math.round(amountMinor * 0.01);

  return {
    amountMinor,
    feeMinor,
    totalMinor: amountMinor + feeMinor,
  };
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

function transactionIcon(type, direction) {
  if (type === "TICKET_PURCHASE") return "🎟";
  if (type === "PRIZE_CREDIT") return "🏆";
  if (type === "REFUND") return "↩";
  if (type === "WITHDRAWAL") {
    return direction === "CREDIT" ? "↩" : "↗";
  }
  if (type === "DEPOSIT") return "＋";
  if (type === "ADJUSTMENT") return "⇄";
  return direction === "CREDIT" ? "＋" : "−";
}

// Accepts a transaction code or extracts one from a full Telebirr SMS.
function extractTransactionReference(value) {
  const text = String(value || "")
    .trim()
    .toUpperCase();

  if (!text) return "";

  const labeledMatch = text.match(
    /(?:TRANSACTION(?:\s*(?:ID|CODE|REFERENCE|NO\.?))?|TXN(?:\s*(?:ID|CODE|NO\.?))?|REFERENCE|RECEIPT(?:\s*(?:NO\.?|NUMBER))?)\s*[:#\-]?\s*([A-Z0-9]{8,20})/i
  );

  if (labeledMatch?.[1]) return labeledMatch[1];

  const candidates = text.match(/\b[A-Z0-9]{8,20}\b/g) || [];

  const likelyCode = candidates.find(
    (candidate) =>
      /[A-Z]/.test(candidate) &&
      /\d/.test(candidate) &&
      !/^(TELEBIRR|TRANSFER|SUCCESSFUL|PAYMENT|RECEIVED|ACCOUNT)$/.test(
        candidate
      )
  );

  return likelyCode || text.replace(/\s+/g, "");
}

function requestProgress(status, type) {
  if (type === "deposit") {
    if (status === "APPROVED") return 3;
    if (status === "SUBMITTED" || status === "UNDER_REVIEW") return 2;
    if (status === "PENDING") return 1;
    return 0;
  }

  if (status === "COMPLETED") return 3;
  if (status === "PROCESSING") return 2;
  if (status === "PENDING") return 1;
  return 0;
}

function requestStatusDescription(status, type) {
  if (status === "CANCELLED") return "This request was cancelled.";
  if (status === "REJECTED") return "This request was rejected.";
  if (status === "EXPIRED") return "This deposit request expired.";

  if (type === "deposit") {
    if (status === "APPROVED") return "Your wallet has been credited.";
    if (status === "UNDER_REVIEW") return "Your payment is being checked.";
    if (status === "SUBMITTED")
      return "Your payment proof is awaiting verification.";
    return "Waiting for your Telebirr payment.";
  }

  if (status === "COMPLETED") return "Your withdrawal has been completed.";
  if (status === "PROCESSING") return "Your withdrawal is being processed.";
  return "Your withdrawal request is waiting for review.";
}

export default function WalletPage() {
  const [balanceMinor, setBalanceMinor] = useState(0);
  const [currency, setCurrency] = useState("ETB");
  const [transactions, setTransactions] = useState([]);
  const [depositRequests, setDepositRequests] = useState([]);
  const [withdrawalRequests, setWithdrawalRequests] = useState([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [modal, setModal] = useState("");
  const [depositStep, setDepositStep] = useState("amount");
  const [depositAmount, setDepositAmount] = useState("");
  const [activeDeposit, setActiveDeposit] = useState(null);
  const [transactionReference, setTransactionReference] = useState("");
  const [receiptFile, setReceiptFile] = useState(null);
  const [depositLoading, setDepositLoading] = useState(false);
  const [depositError, setDepositError] = useState("");
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  const [withdrawalAmount, setWithdrawalAmount] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientAccount, setRecipientAccount] = useState("");
  const [withdrawalLoading, setWithdrawalLoading] = useState(false);
  const [withdrawalError, setWithdrawalError] = useState("");
  const [withdrawalResult, setWithdrawalResult] = useState(null);

  const [progressPanel, setProgressPanel] = useState("");
  const [toast, setToast] = useState("");
  const [actionLoading, setActionLoading] = useState("");

  const refreshWallet = useCallback(() => {
    setReloadKey((current) => current + 1);
  }, []);

  const showToast = useCallback((message) => {
    setToast(message);
  }, []);

  // Automatically dismiss notifications after 3 seconds.
  useEffect(() => {
    if (!toast) return;

    const timeout = setTimeout(() => {
      setToast("");
    }, 3000);

    return () => clearTimeout(timeout);
  }, [toast]);

  // Load wallet and request histories.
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
          setWithdrawalRequests([]);
          setActiveDeposit(null);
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

        const { data: deposits, error: depositError } = await supabase
          .from("wallet_deposit_requests")
          .select(
            "id, amount_minor, status, provider_reference, expires_at, created_at, rejection_reason"
          )
          .eq("profile_id", user.id)
          .order("created_at", { ascending: false })
          .limit(20);

        if (cancelled) return;
        if (depositError) throw depositError;

        const { data: withdrawals, error: withdrawalError } = await supabase
          .from("wallet_withdrawal_requests")
          .select(
            "id, amount_minor, fee_minor, total_debit_minor, recipient_name, recipient_account, status, provider_reference, admin_note, created_at"
          )
          .eq("profile_id", user.id)
          .order("created_at", { ascending: false })
          .limit(20);

        if (cancelled) return;
        if (withdrawalError) throw withdrawalError;

        setDepositRequests(deposits || []);
        setWithdrawalRequests(withdrawals || []);

        const resumable = (deposits || []).find((request) =>
          ["PENDING", "SUBMITTED", "UNDER_REVIEW"].includes(request.status)
        );

        setActiveDeposit(resumable || null);
      } catch (err) {
        if (!cancelled) setError(err.message || "Something went wrong.");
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

  // Deposit countdown.
  useEffect(() => {
    if (!activeDeposit || activeDeposit.status !== "PENDING") {
      setRemainingSeconds(0);
      return;
    }

    function updateCountdown() {
      setRemainingSeconds(
        Math.max(
          0,
          Math.floor(
            (new Date(activeDeposit.expires_at).getTime() - Date.now()) / 1000
          )
        )
      );
    }

    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);

    return () => clearInterval(interval);
  }, [activeDeposit]);

  // Create a new deposit request.
  async function createDepositRequest(event) {
    event.preventDefault();
    setDepositError("");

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

    setDepositLoading(true);

    try {
      const { data, error: rpcError } = await supabase.rpc(
        "create_wallet_deposit_request",
        { p_amount_minor: Math.round(amount * 100) }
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
      setTransactionReference("");
      setReceiptFile(null);
      setDepositAmount("");
      refreshWallet();
    } catch (err) {
      setDepositError(err.message || "Could not create deposit request.");
    } finally {
      setDepositLoading(false);
    }
  }

  // Copy Telebirr number and show feedback.
  async function copyTelebirrNumber() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(TELEBIRR_NUMBER);
      } else {
        const input = document.createElement("textarea");
        input.value = TELEBIRR_NUMBER;
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.appendChild(input);
        input.select();
        const copied = document.execCommand("copy");
        input.remove();

        if (!copied) throw new Error("Copy was not successful.");
      }

      showToast("Telebirr number copied.");
    } catch {
      showToast(`Telebirr number: ${TELEBIRR_NUMBER}`);
    }
  }

  // Submit proof in the second deposit step.
  async function submitDepositProof(event) {
    event.preventDefault();
    setDepositError("");

    if (!activeDeposit) return;

    const reference = extractTransactionReference(transactionReference);

    if (!reference && !receiptFile) {
      setDepositError("Enter your transaction code or upload a receipt.");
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

      setActiveDeposit((current) =>
        current
          ? {
              ...current,
              status: "SUBMITTED",
              provider_reference: reference || null,
            }
          : current
      );

      setTransactionReference("");
      setReceiptFile(null);
      setDepositStep("submitted");
      showToast("Payment proof submitted successfully.");
      refreshWallet();
    } catch (err) {
      if (uploadedPath) {
        await supabase.storage.from(RECEIPT_BUCKET).remove([uploadedPath]);
      }

      setDepositError(err.message || "Could not submit payment proof.");
    } finally {
      setDepositLoading(false);
    }
  }

  // Open an existing deposit request from the progress panel.
  function openExistingDeposit(request) {
    setActiveDeposit(request);
    setDepositStep(
      request.status === "PENDING"
        ? "instructions"
        : request.status === "SUBMITTED" || request.status === "UNDER_REVIEW"
          ? "submitted"
          : "amount"
    );
    setDepositError("");
    setModal("deposit");
    setProgressPanel("");
  }

  function openNewDeposit() {
    const existing = depositRequests.find((request) =>
      ["PENDING", "SUBMITTED", "UNDER_REVIEW"].includes(request.status)
    );

    if (existing) {
      openExistingDeposit(existing);
      return;
    }

    setActiveDeposit(null);
    setDepositStep("amount");
    setDepositAmount("");
    setTransactionReference("");
    setReceiptFile(null);
    setDepositError("");
    setModal("deposit");
  }

  // Cancel a deposit only while the database still considers it PENDING.
  async function cancelDeposit(request = activeDeposit) {
    if (!request) {
      setModal("");
      return;
    }

    if (request.status !== "PENDING") {
      setModal("");
      showToast(
        "Payment proof has already been submitted. This request cannot be cancelled here."
      );
      return;
    }

    if (actionLoading) return;

    setActionLoading(request.id);

    try {
      const { data, error: rpcError } = await supabase.rpc(
        "cancel_wallet_deposit_request",
        { p_request_id: request.id }
      );

      if (rpcError) throw rpcError;
      if (!data?.success) {
        throw new Error("The deposit request could not be cancelled.");
      }

      setModal("");
      setActiveDeposit(null);
      showToast("Deposit request cancelled.");
      refreshWallet();
    } catch (err) {
      showToast(err.message || "Could not cancel deposit request.");
    } finally {
      setActionLoading("");
    }
  }

  // Submit a withdrawal request.
  async function submitWithdrawal(event) {
    event.preventDefault();
    setWithdrawalError("");
    setWithdrawalResult(null);

    const amount = Number(withdrawalAmount);
    const normalizedPhone = recipientAccount.replace(/[\s-]/g, "");

    if (
      !Number.isFinite(amount) ||
      !/^\d+(\.\d{1,2})?$/.test(withdrawalAmount.trim()) ||
      amount < 50 ||
      amount > 10000
    ) {
      setWithdrawalError("Enter an amount between 50 and 10,000 ETB.");
      return;
    }

    if (recipientName.trim().length < 2) {
      setWithdrawalError("Enter your Telebirr account name.");
      return;
    }

    if (!/^(09\d{8}|\+2519\d{8}|2519\d{8})$/.test(normalizedPhone)) {
      setWithdrawalError("Enter a valid Ethiopian Telebirr phone number.");
      return;
    }

    const preview = calculateWithdrawal(withdrawalAmount);

    if (balanceMinor < preview.totalMinor) {
      setWithdrawalError(
        `Insufficient balance. You need ${formatETB(
          preview.totalMinor
        )} including the 1% fee.`
      );
      return;
    }

    setWithdrawalLoading(true);

    try {
      const { data, error: rpcError } = await supabase.rpc(
        "create_wallet_withdrawal_request",
        {
          p_amount_minor: preview.amountMinor,
          p_recipient_name: recipientName.trim(),
          p_recipient_account: normalizedPhone,
        }
      );

      if (rpcError) throw rpcError;
      if (!data?.success || !data?.request_id) {
        throw new Error("Could not create your withdrawal request.");
      }

      setWithdrawalResult({
        ...data,
        payout_minor: Number(data.payout_minor ?? preview.amountMinor),
        fee_minor: Number(data.fee_minor ?? preview.feeMinor),
        total_debit_minor: Number(data.total_debit_minor ?? preview.totalMinor),
      });

      setWithdrawalAmount("");
      setRecipientName("");
      setRecipientAccount("");
      showToast("Withdrawal request submitted.");
      refreshWallet();
    } catch (err) {
      setWithdrawalError(err.message || "Could not submit withdrawal request.");
    } finally {
      setWithdrawalLoading(false);
    }
  }

  // Cancel a pending withdrawal. The RPC returns the complete debit.
  async function cancelWithdrawal(request) {
    if (!request || request.status !== "PENDING" || actionLoading) return;

    setActionLoading(request.id);

    try {
      const { data, error: rpcError } = await supabase.rpc(
        "cancel_wallet_withdrawal_request",
        { p_request_id: request.id }
      );

      if (rpcError) throw rpcError;
      if (!data?.success) {
        throw new Error("The withdrawal request could not be cancelled.");
      }

      setModal("");
      showToast(
        `Withdrawal cancelled. ${formatETB(
          data.refunded_minor || request.total_debit_minor
        )} returned to your wallet.`
      );
      refreshWallet();
    } catch (err) {
      showToast(err.message || "Could not cancel withdrawal.");
    } finally {
      setActionLoading("");
    }
  }

  function openWithdrawal() {
    setWithdrawalError("");
    setWithdrawalResult(null);
    setWithdrawalAmount("");
    setRecipientName("");
    setRecipientAccount("");
    setModal("withdraw");
  }

  function closeModal() {
    setModal("");
    setDepositError("");
    setWithdrawalError("");
  }

  const withdrawalPreview = calculateWithdrawal(withdrawalAmount);

  const activeDepositRequests = useMemo(
    () =>
      depositRequests.filter((request) =>
        ["PENDING", "SUBMITTED", "UNDER_REVIEW"].includes(request.status)
      ),
    [depositRequests]
  );

  const activeWithdrawalRequests = useMemo(
    () =>
      withdrawalRequests.filter((request) =>
        ["PENDING", "PROCESSING"].includes(request.status)
      ),
    [withdrawalRequests]
  );

  const pendingRequest =
    activeDeposit?.status === "PENDING" && remainingSeconds > 0;

  {
    /* Wallet Balance */
  }
  <section className={`mini-wallet-card ${loading ? "is-loading" : ""}`}>
    <div className="mini-wallet-card-top">
      <span className="wallet-balance-label">AVAILABLE BALANCE</span>
      <span className="mini-wallet-symbol">{currency}</span>
    </div>

    <div className="mini-wallet-balance">
      {loading ? (
        <div className="wallet-balance-skeleton" aria-label="Loading balance" />
      ) : (
        formatETB(balanceMinor)
      )}
    </div>

    <div className="mini-wallet-card-bottom">
      <span>AYEN WALLET</span>
      <span className="wallet-secure-label">
        <span className="wallet-secure-dot" />
        YOUR ACCOUNT
      </span>
    </div>
  </section>;

  return (
    <div className="mini-page wallet-page">
      <div className="mini-page-heading wallet-page-heading">
        <div className="wallet-heading-content">
          <span className="wallet-eyebrow">AYEN ACCOUNT</span>
          <h1>My Wallet</h1>
          <p>Your balance and transactions in one place.</p>
        </div>

        <div className="mini-heading-icon wallet-heading-icon">
          <svg
            viewBox="0 0 24 24"
            width="23"
            height="23"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="5" width="18" height="15" rx="2.5" />
            <path d="M3 8h18M16 14h5" />
            <circle cx="16" cy="14" r=".7" fill="currentColor" />
            <path d="M6 5V4a2 2 0 0 1 2-2h10" />
          </svg>
        </div>
      </div>

      {/* Balance */}
      <section className={`mini-wallet-card ${loading ? "is-loading" : ""}`}>
        <div className="mini-wallet-card-top">
          <span>YOUR MONEY</span>
          <span className="mini-wallet-symbol">{currency}</span>
        </div>

        <div className="mini-wallet-balance">
          {loading ? (
            <div
              className="wallet-balance-skeleton"
              aria-label="Loading balance"
            />
          ) : (
            formatETB(balanceMinor)
          )}
        </div>

        <div className="mini-wallet-card-bottom">
          <span>AYEN LOTTERY WALLET</span>
          <span>ETB</span>
        </div>
      </section>

      {/* Main actions */}
      <div className="mini-wallet-actions">
        <button type="button" onClick={openNewDeposit}>
          <span className="wallet-action-symbol">＋</span>
          <span>Deposit</span>
        </button>

        <button type="button" onClick={openWithdrawal}>
          <span className="wallet-action-symbol">↗</span>
          <span>Withdraw</span>
        </button>
      </div>

      {/* Deposit modal */}
      {modal === "deposit" && (
        <div
          className="wallet-modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <section
            className="wallet-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="wallet-deposit-title"
          >
            <div className="wallet-modal-heading">
              <div>
                <span className="wallet-eyebrow">TELEBIRR DEPOSIT</span>
                <h2 id="wallet-deposit-title">Add money</h2>
              </div>

              <button
                type="button"
                className="wallet-modal-close"
                onClick={() => cancelDeposit(activeDeposit)}
                disabled={Boolean(actionLoading)}
                aria-label="Close or cancel deposit"
              >
                {actionLoading === activeDeposit?.id ? "…" : "×"}
              </button>
            </div>

            {depositError && (
              <div className="wallet-message error">{depositError}</div>
            )}

            {depositStep === "amount" && (
              <form onSubmit={createDepositRequest}>
                <p className="wallet-description">
                  Choose an amount to add to your AYEN wallet.
                </p>

                <div className="wallet-quick-amounts">
                  {QUICK_DEPOSIT_AMOUNTS.map((amount) => (
                    <button
                      type="button"
                      key={amount}
                      className={
                        Number(depositAmount) === amount ? "selected" : ""
                      }
                      onClick={() => setDepositAmount(String(amount))}
                    >
                      {amount.toLocaleString("en-US")}
                    </button>
                  ))}
                </div>

                <label className="wallet-field-label">
                  Custom amount (ETB)
                </label>

                <input
                  className="wallet-input"
                  type="number"
                  inputMode="decimal"
                  min="50"
                  max="10000"
                  step="0.01"
                  value={depositAmount}
                  onChange={(event) => setDepositAmount(event.target.value)}
                  placeholder="Enter amount"
                  required
                />

                <p className="wallet-field-hint">
                  Minimum 50 ETB · Maximum 10,000 ETB
                </p>

                <button
                  type="submit"
                  className="wallet-primary-button"
                  disabled={depositLoading}
                >
                  {depositLoading ? "Creating request..." : "Continue"}
                </button>
              </form>
            )}

            {depositStep === "instructions" && activeDeposit && (
              <div className="wallet-deposit-instructions">
                <div className="wallet-deposit-amount">
                  {formatETB(activeDeposit.amount_minor)}
                </div>

                <p className="wallet-description">
                  Send exactly this amount to the Telebirr account below.
                  Complete the transfer before the timer expires.
                </p>

                <div className="wallet-telebirr-card">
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
                  className="wallet-copy-button"
                  onClick={copyTelebirrNumber}
                >
                  <span>▣</span> Copy Telebirr number
                </button>

                <div
                  className={`wallet-countdown ${
                    pendingRequest ? "" : "expired"
                  }`}
                >
                  <span>
                    {pendingRequest ? "TIME REMAINING" : "REQUEST EXPIRED"}
                  </span>
                  <strong>
                    {pendingRequest
                      ? formatCountdown(remainingSeconds)
                      : "00:00"}
                  </strong>
                </div>

                {pendingRequest ? (
                  <div className="wallet-payment-next">
                    <p>
                      After completing your Telebirr transfer, continue to
                      submit your transaction reference or receipt.
                    </p>

                    <button
                      type="button"
                      className="wallet-primary-button"
                      onClick={() => {
                        setDepositStep("proof");
                        setDepositError("");
                      }}
                    >
                      I have paid
                    </button>
                  </div>
                ) : (
                  <div className="wallet-message error">
                    This request has expired. Close this window and create a new
                    deposit request if you still need to make a payment.
                  </div>
                )}
              </div>
            )}

            {depositStep === "proof" && activeDeposit && (
              <form onSubmit={submitDepositProof}>
                <div className="wallet-step-indicator">
                  <span className="done">1. Payment instructions</span>
                  <span className="current">2. Submit proof</span>
                </div>

                <p className="wallet-description">
                  Paste the Telebirr transaction code or the full SMS you
                  received. We will try to extract the transaction code
                  automatically.
                </p>

                <label className="wallet-field-label">
                  Telebirr transaction reference
                </label>

                <textarea
                  className="wallet-input wallet-textarea"
                  value={transactionReference}
                  onChange={(event) =>
                    setTransactionReference(event.target.value)
                  }
                  placeholder="Paste transaction code or full Telebirr SMS"
                  rows={4}
                />

                <label className="wallet-field-label">
                  Payment receipt (optional)
                </label>

                <input
                  className="wallet-input wallet-file-input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={(event) =>
                    setReceiptFile(event.target.files?.[0] || null)
                  }
                />

                {receiptFile && (
                  <p className="wallet-file-name">{receiptFile.name}</p>
                )}

                <p className="wallet-field-hint">
                  You can submit a transaction code alone, a receipt alone, or
                  both. Maximum receipt size: 5 MB.
                </p>

                <button
                  type="submit"
                  className="wallet-primary-button"
                  disabled={depositLoading}
                >
                  {depositLoading
                    ? "Submitting proof..."
                    : "Submit payment proof"}
                </button>

                <button
                  type="button"
                  className="wallet-secondary-button"
                  onClick={() => setDepositStep("instructions")}
                >
                  Back to payment instructions
                </button>
              </form>
            )}

            {depositStep === "submitted" && activeDeposit && (
              <div className="wallet-result-state">
                <div className="wallet-result-icon">✓</div>
                <h3>Proof submitted</h3>
                <p>
                  Your deposit of{" "}
                  <strong>{formatETB(activeDeposit.amount_minor)}</strong> is
                  waiting for manual verification.
                </p>
                <p>
                  Your wallet will only be credited after your Telebirr transfer
                  is approved.
                </p>
                <span className="wallet-status-pill submitted">
                  {statusLabel(activeDeposit.status)}
                </span>
                <button
                  type="button"
                  className="wallet-primary-button"
                  onClick={closeModal}
                >
                  Done
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Withdrawal modal */}
      {modal === "withdraw" && (
        <div
          className="wallet-modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <section
            className="wallet-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="wallet-withdraw-title"
          >
            <div className="wallet-modal-heading">
              <div>
                <span className="wallet-eyebrow">TELEBIRR WITHDRAWAL</span>
                <h2 id="wallet-withdraw-title">Withdraw money</h2>
              </div>

              <button
                type="button"
                className="wallet-modal-close"
                onClick={closeModal}
                aria-label="Close withdrawal"
              >
                ×
              </button>
            </div>

            {withdrawalError && (
              <div className="wallet-message error">{withdrawalError}</div>
            )}

            {withdrawalResult ? (
              <div className="wallet-result-state">
                <div className="wallet-result-icon">✓</div>
                <h3>Request submitted</h3>
                <p>Your withdrawal request has been created successfully.</p>

                <div className="wallet-withdraw-summary">
                  <div>
                    <span>Amount you receive</span>
                    <strong>{formatETB(withdrawalResult.payout_minor)}</strong>
                  </div>
                  <div>
                    <span>Withdrawal fee (1%)</span>
                    <strong>{formatETB(withdrawalResult.fee_minor)}</strong>
                  </div>
                  <div className="total">
                    <span>Total wallet deduction</span>
                    <strong>
                      {formatETB(withdrawalResult.total_debit_minor)}
                    </strong>
                  </div>
                </div>

                <span className="wallet-status-pill pending">Pending</span>

                <p>
                  Your withdrawal is waiting for manual processing. The
                  requested amount and fee have been deducted from your
                  available wallet balance.
                </p>

                <button
                  type="button"
                  className="wallet-primary-button"
                  onClick={closeModal}
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={submitWithdrawal}>
                <p className="wallet-description">
                  Enter the amount you want to receive in your Telebirr account.
                  A 1% fee is added to your requested amount.
                </p>

                <label className="wallet-field-label">
                  Amount to receive (ETB)
                </label>

                <input
                  className="wallet-input"
                  type="number"
                  inputMode="decimal"
                  min="50"
                  max="10000"
                  step="0.01"
                  value={withdrawalAmount}
                  onChange={(event) => setWithdrawalAmount(event.target.value)}
                  placeholder="Example: 500"
                  required
                />

                <label className="wallet-field-label">
                  Telebirr account name
                </label>

                <input
                  className="wallet-input"
                  type="text"
                  value={recipientName}
                  onChange={(event) => setRecipientName(event.target.value)}
                  placeholder="Account holder name"
                  maxLength={80}
                  required
                />

                <label className="wallet-field-label">
                  Telebirr phone number
                </label>

                <input
                  className="wallet-input"
                  type="tel"
                  value={recipientAccount}
                  onChange={(event) => setRecipientAccount(event.target.value)}
                  placeholder="09XXXXXXXX"
                  required
                />

                <div className="wallet-withdraw-summary">
                  <div>
                    <span>Amount you receive</span>
                    <strong>{formatETB(withdrawalPreview.amountMinor)}</strong>
                  </div>
                  <div>
                    <span>Withdrawal fee (1%)</span>
                    <strong>{formatETB(withdrawalPreview.feeMinor)}</strong>
                  </div>
                  <div className="total">
                    <span>Total wallet deduction</span>
                    <strong>{formatETB(withdrawalPreview.totalMinor)}</strong>
                  </div>
                </div>

                <p className="wallet-field-hint">
                  Minimum 50 ETB · Maximum 10,000 ETB · Fee is added on top.
                </p>

                <button
                  type="submit"
                  className="wallet-primary-button"
                  disabled={withdrawalLoading}
                >
                  {withdrawalLoading
                    ? "Submitting request..."
                    : "Request withdrawal"}
                </button>
              </form>
            )}
          </section>
        </div>
      )}

      {/* Floating request progress buttons */}
      {!loading && signedIn && (
        <div className="wallet-floating-actions">
          <button
            type="button"
            className={`wallet-floating-button deposit ${
              progressPanel === "deposit" ? "active" : ""
            }`}
            onClick={() =>
              setProgressPanel((current) =>
                current === "deposit" ? "" : "deposit"
              )
            }
          >
            <span className="wallet-floating-icon">＋</span>
            <span>Deposits</span>
            {activeDepositRequests.length > 0 && (
              <b>{activeDepositRequests.length}</b>
            )}
          </button>

          <button
            type="button"
            className={`wallet-floating-button withdrawal ${
              progressPanel === "withdrawal" ? "active" : ""
            }`}
            onClick={() =>
              setProgressPanel((current) =>
                current === "withdrawal" ? "" : "withdrawal"
              )
            }
          >
            <span className="wallet-floating-icon">↗</span>
            <span>Withdrawals</span>
            {activeWithdrawalRequests.length > 0 && (
              <b>{activeWithdrawalRequests.length}</b>
            )}
          </button>
        </div>
      )}

      {progressPanel && (
        <div className="wallet-progress-panel">
          <div className="wallet-progress-heading">
            <div>
              <span className="wallet-eyebrow">YOUR ACTIVITY</span>
              <h3>
                {progressPanel === "deposit"
                  ? "Deposit requests"
                  : "Withdrawal requests"}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setProgressPanel("")}
              aria-label="Close progress panel"
            >
              ×
            </button>
          </div>

          {progressPanel === "deposit" ? (
            depositRequests.length ? (
              depositRequests.map((request) => {
                const progress = requestProgress(request.status, "deposit");
                const canCancel = request.status === "PENDING";

                return (
                  <article className="wallet-progress-card" key={request.id}>
                    <div className="wallet-progress-card-top">
                      <strong>{formatETB(request.amount_minor)}</strong>
                      <span
                        className={`wallet-status-pill ${String(
                          request.status
                        ).toLowerCase()}`}
                      >
                        {statusLabel(request.status)}
                      </span>
                    </div>

                    <div className="wallet-progress-track">
                      <span style={{ width: `${(progress / 3) * 100}%` }} />
                    </div>

                    <p>{requestStatusDescription(request.status, "deposit")}</p>
                    <small>{formatDate(request.created_at)}</small>

                    {request.rejection_reason && (
                      <p className="wallet-request-note">
                        Reason: {request.rejection_reason}
                      </p>
                    )}

                    <div className="wallet-progress-actions">
                      {["PENDING", "SUBMITTED", "UNDER_REVIEW"].includes(
                        request.status
                      ) && (
                        <button
                          type="button"
                          onClick={() => openExistingDeposit(request)}
                        >
                          View request
                        </button>
                      )}

                      {canCancel && (
                        <button
                          type="button"
                          className="danger"
                          disabled={actionLoading === request.id}
                          onClick={() => cancelDeposit(request)}
                        >
                          {actionLoading === request.id
                            ? "Cancelling..."
                            : "Cancel"}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            ) : (
              <div className="wallet-progress-empty">
                <span>＋</span>
                <p>No deposit requests yet.</p>
              </div>
            )
          ) : withdrawalRequests.length ? (
            withdrawalRequests.map((request) => {
              const progress = requestProgress(request.status, "withdrawal");
              const canCancel = request.status === "PENDING";

              return (
                <article className="wallet-progress-card" key={request.id}>
                  <div className="wallet-progress-card-top">
                    <strong>{formatETB(request.amount_minor)}</strong>
                    <span
                      className={`wallet-status-pill ${String(
                        request.status
                      ).toLowerCase()}`}
                    >
                      {statusLabel(request.status)}
                    </span>
                  </div>

                  <div className="wallet-progress-track">
                    <span style={{ width: `${(progress / 3) * 100}%` }} />
                  </div>

                  <p>
                    {requestStatusDescription(request.status, "withdrawal")}
                  </p>
                  <small>{formatDate(request.created_at)}</small>
                  <small>To: {request.recipient_account}</small>

                  {request.admin_note && (
                    <p className="wallet-request-note">
                      Note: {request.admin_note}
                    </p>
                  )}

                  {canCancel && (
                    <div className="wallet-progress-actions">
                      <button
                        type="button"
                        className="danger"
                        disabled={actionLoading === request.id}
                        onClick={() => cancelWithdrawal(request)}
                      >
                        {actionLoading === request.id
                          ? "Cancelling..."
                          : "Cancel and refund"}
                      </button>
                    </div>
                  )}
                </article>
              );
            })
          ) : (
            <div className="wallet-progress-empty">
              <span>↗</span>
              <p>No withdrawal requests yet.</p>
            </div>
          )}
        </div>
      )}

      {/* Recent transactions */}
      <div className="mini-section-heading mini-wallet-history-heading">
        <div>
          <h2>Recent transactions</h2>
          <p>Your latest 30 wallet transactions</p>
        </div>

        {loading ? (
          <div className="wallet-refresh-skeleton" />
        ) : (
          <button
            type="button"
            className="mini-wallet-refresh"
            onClick={refreshWallet}
            disabled={refreshing}
          >
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        )}
      </div>

      {loading && (
        <div className="mini-wallet-transactions-skeleton">
          {[1, 2].map((item) => (
            <div className="mini-wallet-transaction-skeleton" key={item}>
              <div className="wallet-transaction-skeleton-icon" />

              <div className="wallet-transaction-skeleton-info">
                <div className="wallet-skeleton-line wallet-skeleton-title" />
                <div className="wallet-skeleton-line wallet-skeleton-subtitle" />
                <div className="wallet-skeleton-line wallet-skeleton-status" />
              </div>

              <div className="wallet-transaction-skeleton-amount">
                <div className="wallet-skeleton-line wallet-skeleton-price" />
                <div className="wallet-skeleton-line wallet-skeleton-balance" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && !signedIn && (
        <div className="mini-empty-state">
          <span>!</span>
          <h3>Connect your Telegram account</h3>
          <p>Sign in through the AYEN Telegram Mini App to view your wallet.</p>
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
        <div className="wallet-transactions-list">
          {transactions.length ? (
            transactions.map((transaction) => {
              const isCredit = transaction.direction === "CREDIT";

              return (
                <article
                  className="wallet-transaction-row"
                  key={transaction.id}
                >
                  <div
                    className={`wallet-transaction-icon ${
                      isCredit ? "credit" : "debit"
                    }`}
                  >
                    {transactionIcon(transaction.type, transaction.direction)}
                  </div>

                  <div className="wallet-transaction-details">
                    <strong>{transactionTitle(transaction)}</strong>
                    <span>{formatDate(transaction.created_at)}</span>
                    <span
                      className={`wallet-transaction-status ${String(
                        transaction.status
                      ).toLowerCase()}`}
                    >
                      {statusLabel(transaction.status)}
                    </span>
                  </div>

                  <div className="wallet-transaction-value">
                    <strong className={isCredit ? "credit" : "debit"}>
                      {isCredit ? "+" : "−"}
                      {formatETB(transaction.amount_minor)}
                    </strong>

                    {transaction.balance_after_minor !== null &&
                      transaction.balance_after_minor !== undefined && (
                        <span>
                          Balance {formatETB(transaction.balance_after_minor)}
                        </span>
                      )}
                  </div>
                </article>
              );
            })
          ) : (
            <div className="wallet-transactions-empty">
              <span>◈</span>
              <h3>No transactions yet</h3>
              <p>
                Your deposits, purchases, refunds, and prizes will appear here.
              </p>
            </div>
          )}
        </div>
      )}

      {toast && (
        <div className="wallet-toast" role="status">
          <span className="wallet-toast-icon">✓</span>
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
