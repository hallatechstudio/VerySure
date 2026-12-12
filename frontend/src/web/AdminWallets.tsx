import React, { useEffect, useState } from "react";
import { api } from "../api";
import { money, roles, type Role } from "../domain";
import { Icon, C } from "../theme";
import {
  Empty,
  Info,
  ListToolbar,
  Notice,
  PageHeading,
  Status,
  date,
  useAdminList,
} from "./AdminUI";

type Account = {
  id: string;
  name: string;
  email: string;
  role: Role;
  organization?: string;
  status: string;
  wallet: { balanceKobo: number } | null;
};
type Summary = {
  accounts: number;
  funded: number;
  empty: number;
  balanceKobo: number;
};
type Transaction = {
  id: string;
  type: string;
  amountKobo: number;
  note: string;
  reference: string;
  createdAt: string;
};
const roleName = (value: Role) =>
  roles.find((role) => role.value === value)?.title ?? value;
const transactionNames: Record<string, string> = {
  topup: "Top-up",
  charge: "Service charge",
  admin_credit: "Admin credit",
  transfer_in: "Transfer received",
  transfer_out: "Transfer sent",
};

export function AdminWallets() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [balance, setBalance] = useState("");
  const [summary, setSummary] = useState<Summary>();
  const [summaryError, setSummaryError] = useState("");
  const [selected, setSelected] = useState<Account>();
  const [version, setVersion] = useState(0);
  const filters = { search: query, role: "manufacturer", status, balance };
  const list = useAdminList<Account>("/api/admin/wallets", filters);
  const serialized = JSON.stringify(filters);
  useEffect(() => {
    let active = true;
    setSummary(undefined);
    setSummaryError("");
    const params = new URLSearchParams();
    Object.entries(JSON.parse(serialized) as Record<string, string>).forEach(
      ([key, value]) => {
        if (value) params.set(key, value);
      },
    );
    api<Summary>(`/api/admin/wallets/summary?${params}`)
      .then((data) => {
        if (active) setSummary(data);
      })
      .catch((e: Error) => {
        if (active) setSummaryError(e.message);
      });
    return () => {
      active = false;
    };
  }, [serialized, version]);
  function refresh() {
    void list.refresh();
    setVersion((value) => value + 1);
  }
  if (selected)
    return (
      <WalletDetails
        account={selected}
        onBack={() => {
          setSelected(undefined);
          refresh();
        }}
      />
    );
  return (
    <>
      <PageHeading
        title="Manufacturer wallets"
        description="Oversee company balances and transactions. Consumer scanning and regulatory review remain free."
        action={
          <button className="ad-button" disabled={list.busy} onClick={refresh}>
            <Icon name="refresh-outline" size={16} color={C.ink} /> Refresh
          </button>
        }
      />
      <Notice error={list.error || summaryError} />
      <div className="ad-metrics">
        {[
          {
            title: "Total wallet balance",
            value: summary ? money(summary.balanceKobo) : "—",
            icon: "wallet-outline",
            detail: "Current balances, not payment revenue",
          },
          {
            title: "Manufacturer accounts",
            value: summary?.accounts.toLocaleString() ?? "—",
            icon: "people-outline",
            detail: "Across the selected filters",
          },
          {
            title: "Funded wallets",
            value: summary?.funded.toLocaleString() ?? "—",
            icon: "checkmark-circle-outline",
            detail: "Balance above ₦0.00",
          },
          {
            title: "Zero balances",
            value: summary?.empty.toLocaleString() ?? "—",
            icon: "ellipse-outline",
            detail: "Including accounts without a wallet",
          },
        ].map((item) => (
          <div className="ad-metric" key={item.title}>
            <span>
              {item.title}
              <Icon name={item.icon} size={18} color={C.muted} />
            </span>
            <strong style={{ fontSize: 26, overflowWrap: "anywhere" }}>
              {item.value}
            </strong>
            <small>{item.detail}</small>
          </div>
        ))}
      </div>
      <div className="ad-panel">
        <div className="ad-panel-heading">
          <div>
            <h2>Company wallets</h2>
            <p className="ad-muted">
              Search by name, email or Verysure ID. Open a wallet to inspect its
              ledger.
            </p>
          </div>
        </div>
        <ListToolbar
          search={search}
          onSearch={setSearch}
          onSubmit={() => {
            if (query === search.trim()) refresh();
            else setQuery(search.trim());
          }}
          busy={list.busy}
        >
          <select
            aria-label="Filter account status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All account statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
          <select
            aria-label="Filter wallet balance"
            value={balance}
            onChange={(e) => setBalance(e.target.value)}
          >
            <option value="">All balances</option>
            <option value="funded">Funded wallets</option>
            <option value="empty">Zero balances</option>
          </select>
        </ListToolbar>
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Verysure ID</th>
                <th>Role</th>
                <th>Account status</th>
                <th>Wallet balance</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((account) => (
                <tr key={account.id}>
                  <td>
                    <strong>{account.name}</strong>
                    <small>{account.email}</small>
                  </td>
                  <td className="ad-code">{account.id}</td>
                  <td>
                    {account.role === "monitor"
                      ? account.organization || "Certifying body"
                      : roleName(account.role)}
                  </td>
                  <td>
                    <Status value={account.status} />
                  </td>
                  <td>
                    <strong>{money(account.wallet?.balanceKobo ?? 0)}</strong>
                    {!account.wallet && <small>Wallet not created</small>}
                  </td>
                  <td>
                    <div className="ad-actions">
                      <button
                        className="ad-text-button"
                        onClick={() => setSelected(account)}
                      >
                        View wallet ↗
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!list.items.length && (
          <Empty
            title={list.busy ? "Loading wallets" : "No matching wallets"}
            text="Try a different name, ID or filter."
            icon="wallet-outline"
          />
        )}
        {list.pagination}
      </div>
    </>
  );
}

function WalletDetails({
  account,
  onBack,
}: {
  account: Account;
  onBack: () => void;
}) {
  const [type, setType] = useState("");
  const [current, setCurrent] = useState(account);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const endpoint = `/api/admin/wallets/${account.id}/transactions`;
  const list = useAdminList<Transaction>(endpoint, { type });
  useEffect(() => {
    let active = true;
    api<{ account: Account }>(endpoint)
      .then((data) => {
        if (active) {
          setCurrent(data.account);
          setError("");
        }
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [endpoint, version]);
  return (
    <>
      <button className="ad-text-button" onClick={onBack}>
        ← All wallets
      </button>
      <PageHeading
        title={`${current.name}’s wallet`}
        description={`${current.role === "monitor" ? current.organization || "Certifying body" : roleName(current.role)} · Verysure ID ${current.id}`}
        action={
          <div className="ad-actions">
            <button
              className="ad-button"
              disabled={list.busy}
              onClick={() => {
                void list.refresh();
                setVersion((value) => value + 1);
              }}
            >
              Refresh
            </button>
          </div>
        }
      />
      <Notice error={list.error || error} />
      <div className="ad-two-columns">
        <div className="ad-panel ad-padded">
          <span className="ad-eyebrow">AVAILABLE BALANCE</span>
          <h2 style={{ fontSize: 36, margin: "12px 0" }}>
            {money(current.wallet?.balanceKobo ?? 0)}
          </h2>
          <p className="ad-muted">
            {current.wallet
              ? "Current wallet balance in Nigerian naira."
              : "This account does not have a wallet yet."}
          </p>
        </div>
        <div className="ad-panel ad-padded">
          <Info
            rows={[
              ["Account holder", current.name],
              ["Email", current.email],
              [
                "Role",
                current.role === "monitor"
                  ? current.organization || "Certifying body"
                  : roleName(current.role),
              ],
              ["Account status", <Status value={current.status} />],
            ]}
          />
        </div>
      </div>
      <div className="ad-panel">
        <div className="ad-panel-heading">
          <div>
            <h2>Transaction history</h2>
            <p className="ad-muted">
              Recorded wallet credits and debits. Pending payments appear after
              settlement.
            </p>
          </div>
          <select
            aria-label="Filter transaction type"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="">All transactions</option>
            {Object.entries(transactionNames).map(([value, title]) => (
              <option key={value} value={value}>
                {title}
              </option>
            ))}
          </select>
        </div>
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Transaction</th>
                <th>Description</th>
                <th>Reference</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    {date(item.createdAt)}
                    <small>
                      {new Date(item.createdAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </small>
                  </td>
                  <td>{transactionNames[item.type] ?? item.type}</td>
                  <td
                    style={{
                      maxWidth: 260,
                      overflowWrap: "anywhere",
                      whiteSpace: "normal",
                    }}
                  >
                    {item.note}
                  </td>
                  <td
                    style={{
                      maxWidth: 240,
                      overflowWrap: "anywhere",
                      whiteSpace: "normal",
                    }}
                    className="ad-code"
                  >
                    {item.reference}
                  </td>
                  <td>
                    <strong
                      style={{ color: item.amountKobo >= 0 ? C.green : C.red }}
                    >
                      {item.amountKobo > 0 ? "+" : ""}
                      {money(item.amountKobo)}
                    </strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!list.items.length && (
          <Empty
            title={list.busy ? "Loading transactions" : "No transactions yet"}
            text="Recorded activity for this wallet will appear here."
            icon="receipt-outline"
          />
        )}
        {list.pagination}
      </div>
    </>
  );
}
