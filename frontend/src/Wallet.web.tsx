import React, { useEffect, useRef, useState } from "react";
import { api } from "./api";
import {
  amountToKobo,
  money,
  uid,
  type Payment,
  type Transaction,
} from "./domain";
import { useStore } from "./store";
import { C, Icon } from "./theme";

const activityTitle = (transaction: Transaction) => {
  switch (transaction.type) {
    case "topup":
      return "Wallet funding";
    case "charge":
      return "Batch activation";
    case "admin_credit":
      return "Wallet adjustment";
    case "transfer_in":
      return "Money received";
    case "transfer_out":
      return "Payment";
  }
};

export function Wallet() {
  const { user } = useStore();
  if (user?.role !== "manufacturer")
    return <p>Company wallets are available to manufacturers.</p>;
  return <ManufacturerWallet key={user.id} />;
}

function ManufacturerWallet() {
  const {
    state,
    user,
    request,
    refresh,
    paymentProvider,
    manufacturerBatchFeeKobo,
  } = useStore();
  const [amount, setAmount] = useState(
    String(Math.max(100, manufacturerBatchFeeKobo / 100)),
  );
  const [requestKey, setRequestKey] = useState(uid);
  const [checkout, setCheckout] = useState<Payment>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [checkoutError, setCheckoutError] = useState("");
  const [notice, setNotice] = useState("");
  const [limit, setLimit] = useState(10);
  const latest = useRef({ payments: state.payments, refresh });
  latest.current = { payments: state.payments, refresh };
  const checking = useRef(false);
  const transactions = state.transactions
    .filter((item) => item.userId === user!.id && item.amountKobo !== 0)
    .slice()
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const balance = state.wallets[user!.id]?.balanceKobo ?? 0;
  const available =
    paymentProvider === "paystack" || paymentProvider === "gateway";

  useEffect(() => {
    let active = true;
    async function reconcile() {
      if (checking.current) return;
      checking.current = true;
      try {
        for (const payment of latest.current.payments
          .filter(
            (item) =>
              item.userId === user!.id &&
              item.provider === "paystack" &&
              item.status === "pending",
          )
          .slice(0, 5)) {
          if (!active) break;
          try {
            const result = await api<{ status: string }>(
              `/api/payments/${payment.id}/verify`,
              "POST",
            );
            if (active && result.status === "settled") {
              setNotice("Payment confirmed. Your wallet has been updated.");
              setCheckout((current) =>
                current?.id === payment.id ? undefined : current,
              );
              setCheckoutError("");
            }
          } catch {
            // Old or incomplete checkouts are not wallet transactions. Explicit checks show errors below.
          }
        }
        if (active) await latest.current.refresh();
      } catch {
        // The shared store reports connection problems; never label an unverified payment successful.
      } finally {
        checking.current = false;
      }
    }
    const onFocus = () => {
      void reconcile();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") onFocus();
    };
    onFocus();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [user!.id]);

  useEffect(() => {
    if (!checkout) return;
    const saved = state.payments.find((item) => item.id === checkout.id);
    if (saved?.status === "settled") {
      setCheckout(undefined);
      setCheckoutError("");
      setNotice("Payment confirmed. Your wallet has been updated.");
    } else if (saved?.status === "cancelled") {
      setCheckout(undefined);
      setCheckoutError("");
    }
  }, [state.payments, checkout?.id]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || checkout || !available) return;
    setError("");
    setNotice("");
    setCheckoutError("");
    let amountKobo: number;
    try {
      amountKobo = amountToKobo(amount, 100);
    } catch (failure) {
      setError((failure as Error).message);
      return;
    }
    setBusy(true);
    // Open during the click so browsers do not block checkout after the API responds.
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    try {
      const payment = await request<Payment>("/api/payments", "POST", {
        amountKobo,
        method:
          paymentProvider === "paystack"
            ? "Paystack checkout"
            : "International card",
        idempotencyKey: requestKey,
      });
      setRequestKey(uid());
      if (!payment.checkoutUrl) {
        tab?.close();
        setError("Checkout is unavailable. Please try again later.");
        return;
      }
      const url = new URL(payment.checkoutUrl);
      if (url.protocol !== "https:")
        throw new Error(
          "Secure checkout is unavailable. Please try again later.",
        );
      setCheckout(payment);
      if (tab) tab.location.href = url.href;
    } catch (failure) {
      tab?.close();
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function checkPayment() {
    if (!checkout || busy) return;
    setBusy(true);
    setCheckoutError("");
    setNotice("");
    try {
      if (checkout.provider === "paystack") {
        const result = await request<{ status: string }>(
          `/api/payments/${checkout.id}/verify`,
        );
        if (result.status === "settled") {
          setNotice("Payment confirmed. Your wallet has been updated.");
          setCheckout(undefined);
        } else {
          setCheckoutError(
            "Payment has not been confirmed yet. Complete checkout, then check again.",
          );
        }
      } else {
        await refresh();
        setCheckoutError("Your balance will update once payment is confirmed.");
      }
    } catch {
      setCheckoutError(
        "We could not confirm this payment. Please try again or contact support if you were debited.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mw-wallet" aria-label="Company wallet">
      <style>{walletStyles}</style>
      <header className="mw-heading">
        <div>
          <span className="mw-eyebrow">COMPANY FINANCES</span>
          <h1>Wallet</h1>
          <p>Fund your wallet and manage batch activation payments.</p>
        </div>
      </header>
      {notice && (
        <div className="mw-notice" role="status">
          <Icon name="checkmark-circle-outline" size={18} color={C.green} />
          <span>{notice}</span>
          <button
            type="button"
            aria-label="Dismiss confirmation"
            onClick={() => setNotice("")}
          >
            <Icon name="close-outline" size={17} />
          </button>
        </div>
      )}
      <div className="mw-grid">
        <section className="mw-balance">
          <div className="mw-balance-label">
            <span className="mw-icon">
              <Icon name="wallet-outline" size={23} color={C.red} />
            </span>
            <span>Available balance</span>
          </div>
          <strong className="mw-amount">{money(balance)}</strong>
          <span className="mw-balance-note">
            Ready to use for batch activation
          </span>
          <div className="mw-balance-footer">
            <Icon name="layers-outline" size={18} color={C.muted} />
            <p>
              Activate eligible QR batches from <strong>QR batches</strong>.
            </p>
          </div>
        </section>
        <section className="mw-funding">
          <div className="mw-section-title">
            <h2>Add money</h2>
            <Icon name="add-circle-outline" size={22} color={C.muted} />
          </div>
          <p>Choose an amount to fund your company wallet.</p>
          <form onSubmit={submit}>
            <label htmlFor="wallet-amount">Amount in naira</label>
            <div className="mw-input">
              <span aria-hidden="true">₦</span>
              <input
                id="wallet-amount"
                inputMode="decimal"
                autoComplete="off"
                value={amount}
                disabled={busy || !!checkout}
                onChange={(event) => {
                  setAmount(event.target.value);
                  setRequestKey(uid());
                  setError("");
                }}
                aria-describedby="wallet-amount-help"
                required
              />
            </div>
            <div className="mw-presets">
              {[1000, 5000, 10000].map((value) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={Number(amount) === value}
                  disabled={busy || !!checkout}
                  onClick={() => {
                    setAmount(String(value));
                    setRequestKey(uid());
                    setError("");
                  }}
                >
                  {money(value * 100).replace(".00", "")}
                </button>
              ))}
            </div>
            <small id="wallet-amount-help">
              Minimum ₦100. Funds appear after payment is confirmed.
            </small>
            {error && (
              <p className="mw-error" role="alert">
                {error}
              </p>
            )}
            {!available && (
              <p className="mw-error">
                Online funding is currently unavailable.
              </p>
            )}
            <button
              className="mw-primary"
              type="submit"
              disabled={busy || !!checkout || !available}
            >
              {busy ? "Please wait…" : "Continue to payment"}
              <Icon name="arrow-forward-outline" size={17} color="white" />
            </button>
          </form>
        </section>
      </div>
      {checkout && (
        <section className="mw-checkout" aria-label="Current checkout">
          <div className="mw-checkout-copy">
            <span className="mw-icon">
              <Icon name="card-outline" color={C.red} />
            </span>
            <div>
              <h2>Complete your payment</h2>
              <p>
                {money(checkout.amountKobo)} will be added after confirmation.
              </p>
            </div>
          </div>
          <div className="mw-actions">
            <a
              href={checkout.checkoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mw-primary"
            >
              Open checkout
              <Icon name="open-outline" size={15} color="white" />
            </a>
            <button
              type="button"
              className="mw-secondary"
              onClick={() => {
                void checkPayment();
              }}
              disabled={busy}
            >
              {busy ? "Checking…" : "I've completed payment"}
            </button>
            <button
              type="button"
              className="mw-text-button"
              disabled={busy}
              onClick={() => {
                setCheckout(undefined);
                setCheckoutError("");
              }}
            >
              Dismiss
            </button>
          </div>
          {checkoutError && (
            <p className="mw-error" role="alert">
              {checkoutError}
            </p>
          )}
        </section>
      )}
      <section className="mw-history">
        <header>
          <div>
            <h2>Transaction history</h2>
            <p>Completed wallet funding and payments.</p>
          </div>
          <span className="mw-count">{transactions.length}</span>
        </header>
        {!transactions.length ? (
          <div className="mw-empty">
            <span className="mw-empty-icon">
              <Icon name="receipt-outline" size={27} color={C.muted} />
            </span>
            <h3>No transactions yet</h3>
            <p>Once money is added or spent, it will appear here.</p>
          </div>
        ) : (
          <>
            <div className="mw-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Transaction</th>
                    <th>Date</th>
                    <th className="mw-number">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.slice(0, limit).map((transaction) => (
                    <tr key={transaction.id}>
                      <td>
                        <span className="mw-transaction">
                          <span
                            className={`mw-direction ${transaction.amountKobo > 0 ? "mw-in" : "mw-out"}`}
                          >
                            <Icon
                              name={
                                transaction.amountKobo > 0
                                  ? "arrow-down-outline"
                                  : "arrow-up-outline"
                              }
                              size={16}
                              color={
                                transaction.amountKobo > 0 ? C.green : C.ink
                              }
                            />
                          </span>
                          <strong>{activityTitle(transaction)}</strong>
                        </span>
                      </td>
                      <td>
                        <time dateTime={transaction.date}>
                          {new Date(transaction.date).toLocaleDateString(
                            undefined,
                            { day: "numeric", month: "short", year: "numeric" },
                          )}
                        </time>
                      </td>
                      <td
                        className={`mw-number ${transaction.amountKobo > 0 ? "mw-credit" : ""}`}
                      >
                        {transaction.amountKobo > 0 ? "+" : "−"}
                        {money(Math.abs(transaction.amountKobo))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {transactions.length > limit && (
              <footer>
                <button
                  type="button"
                  className="mw-secondary"
                  onClick={() => setLimit((value) => value + 10)}
                >
                  Show more transactions
                </button>
              </footer>
            )}
          </>
        )}
      </section>
    </section>
  );
}

const walletStyles = `
.mw-wallet{max-width:1120px;width:100%;display:flex;flex-direction:column;gap:24px;color:#30271f}.mw-wallet *{box-sizing:border-box}.mw-wallet button,.mw-wallet input{font:inherit}.mw-wallet button,.mw-wallet a{transition:background .15s}.mw-wallet button{cursor:pointer}.mw-wallet button:disabled{opacity:.5;cursor:default}.mw-wallet :is(button,a,input):focus-visible{outline:3px solid #c4212150;outline-offset:3px}.mw-wallet h1,.mw-wallet h2,.mw-wallet h3,.mw-wallet p{margin:0}.mw-heading h1{font-size:30px!important;letter-spacing:-1px;margin:7px 0 9px}.mw-heading p,.mw-funding>p,.mw-history header p{color:#8b8073;font-size:13px;line-height:1.7}.mw-eyebrow{font-size:10px;letter-spacing:1.6px;color:#9b8872;font-weight:600}.mw-grid{display:grid;grid-template-columns:1.1fr 1fr;gap:22px}.mw-balance,.mw-funding,.mw-history,.mw-checkout{border:1px solid #e8e0d4;border-radius:16px;background:#fffdf9}.mw-balance{padding:32px;display:flex;flex-direction:column;align-items:flex-start;background:linear-gradient(135deg,#fffdf9,#f6f0e6)}.mw-balance-label{display:flex;align-items:center;gap:12px;font-size:13px;color:#7e7163}.mw-icon{display:inline-flex;align-items:center;justify-content:center;background:#f9eae5;border-radius:12px;width:44px;height:44px;flex-shrink:0}.mw-amount{font-size:46px;letter-spacing:-2px;line-height:1.2;margin:28px 0 9px;overflow-wrap:anywhere;max-width:100%;font-variant-numeric:tabular-nums}.mw-balance-note{font-size:12px;color:#8b8073}.mw-balance-footer{display:flex;gap:10px;align-items:center;margin-top:auto;padding-top:32px;font-size:12px;color:#8b8073;line-height:1.7}.mw-balance-footer strong{color:#544738;font-weight:500}.mw-funding{padding:26px}.mw-section-title{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}.mw-wallet h2{font-size:16px;font-weight:600;letter-spacing:-.25px}.mw-funding form{display:flex;flex-direction:column;gap:12px;margin-top:21px}.mw-funding label{font-size:12px;font-weight:500}.mw-input{display:flex;gap:10px;align-items:center;border:1px solid #ded3c1;border-radius:9px;padding:0 14px;background:#fff;height:48px}.mw-input>span{color:#958675;font-size:17px}.mw-input input{border:0;background:transparent;outline:none!important;min-width:0;width:100%;font-size:17px!important;color:#30271f}.mw-input:focus-within{border-color:#c42121;box-shadow:0 0 0 2px #c4212115}.mw-presets{display:flex;gap:8px}.mw-presets button{flex:1;border:1px solid #e8e0d4;background:transparent;border-radius:7px;padding:9px 4px;font-size:12px;color:#706151}.mw-presets button[aria-pressed=true]{background:#faede7;border-color:#e4b9ac;color:#a72b20}.mw-funding small{color:#958675;font-size:11px;line-height:1.7}.mw-primary,.mw-secondary{display:inline-flex;align-items:center;justify-content:center;gap:10px;border:0;border-radius:9px;padding:13px 18px;font-size:12px!important;font-weight:600;text-decoration:none;min-height:44px}.mw-primary{background:#c42121;color:white}.mw-primary:hover{background:#ad1c1c}.mw-secondary{background:#f0eade;color:#443728}.mw-secondary:hover{background:#e9e1d2}.mw-text-button{background:none;border:0;color:#8b8073;padding:10px;font-size:12px}.mw-checkout{padding:22px;display:flex;flex-direction:column;gap:17px}.mw-checkout-copy{display:flex;gap:13px;align-items:center}.mw-checkout-copy p{font-size:12px;color:#8b8073;line-height:1.7;margin-top:5px}.mw-actions{display:flex;flex-wrap:wrap;gap:9px}.mw-error{color:#b32121!important;font-size:12px!important;line-height:1.7}.mw-notice{display:flex;align-items:center;gap:10px;background:#eaf3ec;border:1px solid #d8e6d9;color:#2c6b43;border-radius:10px;padding:14px 16px;font-size:12px}.mw-notice>span{flex:1}.mw-notice button{border:0;background:none;padding:3px;display:flex}.mw-history{overflow:hidden}.mw-history header{display:flex;align-items:center;justify-content:space-between;padding:23px 26px;border-bottom:1px solid #eee6da;gap:12px}.mw-history header p{font-size:12px;margin-top:5px}.mw-count{border-radius:20px;padding:5px 9px;font-size:11px;background:#f0eade;color:#8b8073}.mw-empty{display:flex;flex-direction:column;align-items:center;text-align:center;padding:46px 20px 52px;gap:10px}.mw-empty-icon{width:58px;height:58px;border-radius:50%;background:#f4f0e8;display:flex;align-items:center;justify-content:center;margin-bottom:5px}.mw-empty h3{font-size:14px;font-weight:500}.mw-empty p{font-size:12px;color:#958675;line-height:1.7}.mw-table-wrap{overflow-x:auto}.mw-history table{border-collapse:collapse;width:100%;min-width:420px;text-align:left}.mw-history th{padding:13px 26px;background:#fbf8f2;color:#958675;font-size:10px;font-weight:500;letter-spacing:.5px}.mw-history td{padding:18px 26px;border-top:1px solid #f0e9df;font-size:12px;color:#8b8073}.mw-transaction{display:flex;align-items:center;gap:11px;color:#443728}.mw-transaction strong{font-size:12px;font-weight:500}.mw-direction{display:inline-flex;width:32px;height:32px;align-items:center;justify-content:center;border-radius:9px}.mw-in{background:#ecf3e9}.mw-out{background:#f3eee5}.mw-number{text-align:right!important;white-space:nowrap;font-variant-numeric:tabular-nums}.mw-history td.mw-number{font-weight:600;color:#443728}.mw-history td.mw-credit{color:#287248}.mw-history footer{padding:16px 26px;border-top:1px solid #eee6da;display:flex;justify-content:center}@media(max-width:1000px){.mw-grid{grid-template-columns:1fr}.mw-balance{padding:26px}.mw-balance-footer{padding-top:25px}.mw-amount{font-size:40px;margin-top:22px}}@media(max-width:600px){.mw-wallet{gap:18px}.mw-funding{padding:20px}.mw-history header{padding:20px}.mw-history td,.mw-history th{padding:14px 18px}.mw-actions{flex-direction:column}.mw-actions>a,.mw-actions>button{width:100%}}
`;
