
import { useEffect, useState } from "react";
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

export default function WalletPage() {
  const [balanceMinor, setBalanceMinor] = useState(0);
  const [currency, setCurrency] = useState("ETB");
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadWallet() {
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
        setLoading(false);
        return;
      }

      setSignedIn(true);

      const { data: wallet, error: walletError } = await supabase
        .from("wallets")
        .select("id, balance_minor, currency")
        .eq("profile_id", user.id)
        .maybeSingle();

      if (cancelled) return;

      if (walletError) {
        setError(walletError.message);
        setLoading(false);
        return;
      }

      if (!wallet) {
        setBalanceMinor(0);
        setTransactions([]);
        setLoading(false);
        return;
      }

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

      if (transactionError) {
        setError(transactionError.message);
        setLoading(false);
        return;
      }

      setTransactions(transactionData || []);
      setLoading(false);
    }

    loadWallet();

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mini-page wallet-page">
      <div className="mini-page-heading">
        <div>
          <span className="mini-eyebrow">YOUR MONEY</span>
          <h1>My Wallet</h1>
          <p>Manage your AYEN wallet.</p>
        </div>
        <div className="mini-heading-icon">💳</div>
      </div>

      <div className="mini-wallet-card">
        <div className="mini-wallet-card-top">
          <span>AVAILABLE BALANCE</span>
          <span className="mini-wallet-symbol">◈</span>
        </div>

        <div className="mini-wallet-balance">
          {loading
            ? "..."
            : (balanceMinor / 100).toLocaleString("en-US")}{" "}
          <span>{currency}</span>
        </div>

        <div className="mini-wallet-card-bottom">
          <span>AYEN LOTTERY WALLET</span>
          <span>{currency}</span>
        </div>
      </div>

      <div className="mini-wallet-actions">
        <button disabled title="Coming soon">
          <span>＋</span>
          Deposit
        </button>
        <button disabled title="Coming soon">
          <span>↗</span>
          Withdraw
        </button>
      </div>

      <div className="mini-section-heading">
        <div>
          <h2>Recent transactions</h2>
          <p>Your wallet activity</p>
        </div>
      </div>

      {loading && (
        <p className="muted">Loading your wallet...</p>
      )}

      {!loading && !signedIn && (
        <div className="mini-empty-state">
          <span>✈️</span>
          <h3>Connect your Telegram account</h3>
          <p>
            Sign in through the AYEN Telegram Mini App to view your
            wallet.
          </p>
        </div>
      )}

      {!loading && signedIn && error && (
        <div className="mini-empty-state">
          <span>⚠️</span>
          <h3>Could not load wallet</h3>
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
        <div className="mini-transaction-list">
          {transactions.length > 0 ? (
            transactions.map((transaction) => {
              const direction = transaction.direction;
              const isCredit = direction === "CREDIT";

              return (
                <div className="mini-transaction" key={transaction.id}>
                  <div
                    className={`mini-transaction-icon ${
                      isCredit ? "credit" : "debit"
                    }`}
                  >
                    {isCredit ? "↓" : "↑"}
                  </div>

                  <div className="mini-transaction-info">
                    <strong>{transactionTitle(transaction)}</strong>
                    <span>{formatDate(transaction.created_at)}</span>
                    <span>{transaction.status}</span>
                  </div>

                  <div className="mini-transaction-amount">
                    <strong className={isCredit ? "credit" : "debit"}>
                      {isCredit ? "+" : "-"}
                      {(Number(transaction.amount_minor || 0) / 100).toLocaleString(
                        "en-US"
                      )}{" "}
                      {currency}
                    </strong>
                    <span>{transaction.status}</span>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="mini-empty-state">
              <span>💳</span>
              <h3>No transactions yet</h3>
              <p>Your wallet activity will appear here.</p>
            </div>
          )}
        </div>
      )}

      <p className="mini-demo-notice">
        Wallet deposits and withdrawals are not available yet.
      </p>
    </div>
  );
}
