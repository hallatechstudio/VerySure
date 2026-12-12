import React, { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { useStore } from "../store";
import { roles, type Role } from "../domain";
import { C, Icon } from "../theme";

type DirectoryUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  isSuperAdmin?: boolean;
  organization?: string;
  status: "active" | "suspended";
};
type Filter = { search: string; role: string; status: string };
const emptyFilter: Filter = { search: "", role: "", status: "" };

export function UserDirectory() {
  const { user, request } = useStore();
  const [items, setItems] = useState<DirectoryUser[]>([]);
  const [total, setTotal] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [currentCursor, setCurrentCursor] = useState<string>();
  const [previousCursors, setPreviousCursors] = useState<
    (string | undefined)[]
  >([]);
  const [filter, setFilter] = useState<Filter>(emptyFilter);
  const [applied, setApplied] = useState<Filter>(emptyFilter);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [confirm, setConfirm] = useState<string>();
  const sequence = useRef(0);

  async function load(
    cursor?: string,
    query = applied,
    direction: "reset" | "next" | "previous" = "reset",
  ) {
    const version = ++sequence.current;
    setBusy(true);
    setError("");
    setConfirm(undefined);
    try {
      const params = new URLSearchParams({ search: query.search.trim() });
      if (query.role) params.set("role", query.role);
      if (query.status) params.set("status", query.status);
      if (cursor) params.set("cursor", cursor);
      const result = await api<{
        items: DirectoryUser[];
        nextCursor: string | null;
        total: number;
      }>(`/api/admin/users?${params}`);
      if (version !== sequence.current) return;
      setItems(result.items);
      setTotal(result.total);
      setNextCursor(result.nextCursor);
      setApplied(query);
      if (direction === "next")
        setPreviousCursors((previous) => [...previous, currentCursor]);
      else if (direction === "previous")
        setPreviousCursors((previous) => previous.slice(0, -1));
      else setPreviousCursors([]);
      setCurrentCursor(cursor);
    } catch (e) {
      if (version === sequence.current) setError((e as Error).message);
    } finally {
      if (version === sequence.current) setBusy(false);
    }
  }
  useEffect(() => {
    void load();
    return () => {
      sequence.current++;
    };
  }, []);

  async function changeAccess(account: DirectoryUser) {
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const status = account.status === "active" ? "suspended" : "active";
      await request(`/api/admin/users/${account.id}`, "PATCH", { status });
      setFeedback(
        `${account.name}'s account has been ${status === "active" ? "reactivated" : "suspended"}.`,
      );
      await load();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const first = items.length ? previousCursors.length * 50 + 1 : 0;
  const last = items.length ? first + items.length - 1 : 0;
  return (
    <section className="ud-page" aria-labelledby="ud-title">
      <style>{styles}</style>
      <header className="ud-heading">
        <div>
          <span className="ud-eyebrow">ACCESS MANAGEMENT</span>
          <h1 id="ud-title">User accounts</h1>
          <p>Manage account access across the mobile app and web dashboards.</p>
        </div>
        <button className="ud-button" disabled={busy} onClick={() => load()}>
          <Icon name="refresh-outline" size={16} color={C.ink} />
          Refresh
        </button>
      </header>
      <div className="ud-panel">
        <form
          className="ud-toolbar"
          onSubmit={(event) => {
            event.preventDefault();
            setFeedback("");
            void load(undefined, filter);
          }}
        >
          <div className="ud-search">
            <label htmlFor="ud-search">Search accounts</label>
            <div className="ud-input-wrap">
              <Icon name="search-outline" size={18} color={C.muted} />
              <input
                id="ud-search"
                type="search"
                value={filter.search}
                maxLength={100}
                placeholder="Search name, email or ID…"
                onChange={(event) =>
                  setFilter((previous) => ({
                    ...previous,
                    search: event.target.value,
                  }))
                }
              />
            </div>
          </div>
          <div className="ud-select">
            <label htmlFor="ud-role">Role</label>
            <select
              id="ud-role"
              value={filter.role}
              disabled={busy}
              onChange={(event) => {
                const next = { ...filter, role: event.target.value };
                setFilter(next);
                setFeedback("");
                void load(undefined, next);
              }}
            >
              <option value="">All roles</option>
              {roles.map((role) => (
                <option key={role.value} value={role.value}>
                  {role.title}
                </option>
              ))}
            </select>
          </div>
          <div className="ud-select ud-status-select">
            <label htmlFor="ud-status">Status</label>
            <select
              id="ud-status"
              value={filter.status}
              disabled={busy}
              onChange={(event) => {
                const next = { ...filter, status: event.target.value };
                setFilter(next);
                setFeedback("");
                void load(undefined, next);
              }}
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
          <button
            className="ud-button ud-primary"
            type="submit"
            disabled={busy}
          >
            {busy ? "Updating…" : "Search"}
          </button>
        </form>
        <div className="ud-summary">
          <span aria-live="polite">
            {busy
              ? "Updating directory…"
              : `${total.toLocaleString()} matching ${total === 1 ? "account" : "accounts"}`}
          </span>
          <div>
            <span className="ud-summary-dot" />
            {roles.length} supported roles
            {(applied.search || applied.role || applied.status) && (
              <button
                className="ud-clear"
                disabled={busy}
                onClick={() => {
                  setFilter(emptyFilter);
                  setFeedback("");
                  void load(undefined, emptyFilter);
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        </div>
        {!!error && (
          <div className="ud-message ud-error" role="alert">
            {error}
            <button className="ud-clear" disabled={busy} onClick={() => load()}>
              Retry
            </button>
          </div>
        )}
        {!!feedback && (
          <div className="ud-message ud-success" role="status">
            {feedback}
          </div>
        )}
        <div
          className="ud-table-scroll"
          tabIndex={0}
          role="region"
          aria-label="User accounts table"
          aria-busy={busy}
        >
          <table className="ud-table">
            <caption className="ud-sr-only">
              User account details, supported role, platform, status and access
              actions
            </caption>
            <thead>
              <tr>
                <th scope="col">Account</th>
                <th scope="col">Verysure ID</th>
                <th scope="col">Role</th>
                <th scope="col">Platform</th>
                <th scope="col">Status</th>
                <th scope="col" className="ud-actions-column">
                  Action
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((account) => (
                <React.Fragment key={account.id}>
                  <tr className={confirm === account.id ? "ud-selected" : ""}>
                    <td>
                      <div className="ud-account">
                        <span className="ud-avatar" aria-hidden="true">
                          {account.name
                            .trim()
                            .split(/\s+/)
                            .slice(0, 2)
                            .map((part) => part[0])
                            .join("")
                            .toUpperCase()}
                        </span>
                        <div>
                          <div className="ud-account-name">
                            {account.name}
                            {account.id === user?.id && (
                              <span className="ud-you">You</span>
                            )}
                          </div>
                          <span className="ud-email">{account.email}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="ud-id">{account.id}</span>
                    </td>
                    <td>
                      <span className="ud-role">
                        {account.isSuperAdmin
                          ? "Super Admin"
                          : account.role === "monitor"
                            ? account.organization || "Certifying body"
                            : roles.find((role) => role.value === account.role)
                                ?.title || "Unavailable"}
                      </span>
                    </td>
                    <td>
                      <span className="ud-platform">
                        <Icon
                          name={
                            ["consumer", "retailer", "wholesaler"].includes(
                              account.role,
                            )
                              ? "phone-portrait-outline"
                              : "desktop-outline"
                          }
                          size={14}
                          color={C.muted}
                        />
                        {["consumer", "retailer", "wholesaler"].includes(
                          account.role,
                        )
                          ? "Mobile"
                          : "Web"}
                      </span>
                    </td>
                    <td>
                      <span className={`ud-status ud-${account.status}`}>
                        <span />
                        {account.status === "active" ? "Active" : "Suspended"}
                      </span>
                    </td>
                    <td className="ud-actions-column">
                      {account.id === user?.id ? (
                        <span className="ud-self">Current account</span>
                      ) : account.isSuperAdmin ||
                        (account.role === "admin" && !user?.isSuperAdmin) ? (
                        <span className="ud-self">Super Admin managed</span>
                      ) : (
                        <button
                          className={`ud-row-action ${account.status === "active" ? "ud-suspend" : "ud-reactivate"}`}
                          disabled={busy}
                          aria-label={`${account.status === "active" ? "Suspend" : "Reactivate"} ${account.name}`}
                          onClick={() =>
                            setConfirm((previous) =>
                              previous === account.id ? undefined : account.id,
                            )
                          }
                        >
                          {account.status === "active"
                            ? "Suspend"
                            : "Reactivate"}
                        </button>
                      )}
                    </td>
                  </tr>
                  {confirm === account.id && (
                    <tr className="ud-confirm-row">
                      <td colSpan={6}>
                        <div
                          className="ud-confirm"
                          role="group"
                          aria-label={`Confirm access change for ${account.name}`}
                        >
                          <div>
                            <strong>
                              {account.status === "active"
                                ? "Suspend"
                                : "Reactivate"}{" "}
                              {account.name}?
                            </strong>
                            <p>
                              {account.status === "active"
                                ? "They will be signed out and will not be able to log in until reactivated."
                                : "They will be able to sign in again."}
                            </p>
                          </div>
                          <div className="ud-confirm-buttons">
                            <button
                              className="ud-button"
                              disabled={busy}
                              onClick={() => setConfirm(undefined)}
                            >
                              Cancel
                            </button>
                            <button
                              className="ud-button ud-primary"
                              disabled={busy}
                              onClick={() => changeAccess(account)}
                            >
                              {busy
                                ? "Saving…"
                                : account.status === "active"
                                  ? "Confirm suspension"
                                  : "Reactivate account"}
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
              {!items.length && (
                <tr>
                  <td colSpan={6}>
                    <div className="ud-empty">
                      <Icon
                        name={busy ? "hourglass-outline" : "people-outline"}
                        color={C.muted}
                        size={30}
                      />
                      <strong>
                        {busy
                          ? "Loading accounts…"
                          : error
                            ? "Directory unavailable"
                            : "No accounts found"}
                      </strong>
                      <p>
                        {busy
                          ? "Retrieving the current directory."
                          : error
                            ? "Retry the request when the server is available."
                            : "Try a different search or clear the role and status filters."}
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <footer className="ud-pagination">
          <span>
            Showing{" "}
            <strong>
              {first}–{last}
            </strong>{" "}
            of <strong>{total.toLocaleString()}</strong>
          </span>
          <div>
            <button
              className="ud-button"
              disabled={busy || !previousCursors.length}
              onClick={() =>
                load(
                  previousCursors[previousCursors.length - 1],
                  applied,
                  "previous",
                )
              }
            >
              ← Previous
            </button>
            <span className="ud-page-number">
              Page {previousCursors.length + 1}
            </span>
            <button
              className="ud-button"
              disabled={busy || !nextCursor}
              onClick={() => {
                if (nextCursor) void load(nextCursor, applied, "next");
              }}
            >
              Next →
            </button>
          </div>
        </footer>
      </div>
      <p className="ud-footnote">
        Account actions take effect immediately. Your current account cannot be
        suspended here.
      </p>
    </section>
  );
}

const styles = `
.ud-page{width:100%;color:#210C02;font-family:SpaceGrotesk_400Regular,Arial,sans-serif}.ud-page *{box-sizing:border-box}.ud-page h1,.ud-page p{margin:0}.ud-heading{display:flex;justify-content:space-between;align-items:center;gap:20px;margin-bottom:25px}.ud-eyebrow{font-size:9px;letter-spacing:1.8px;font-family:SpaceGrotesk_600SemiBold,Arial;color:#8B7B6B}.ud-heading h1{font-size:30px;letter-spacing:-1px;font-family:SpaceGrotesk_700Bold,Arial;margin:7px 0 9px;line-height:1.2}.ud-heading p{font-size:12px;line-height:1.7;color:#81756E}.ud-panel{border:1px solid #E8E1D7;border-radius:16px;background:#FDFBF7;overflow:hidden}.ud-toolbar{padding:21px 23px;display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap}.ud-toolbar label{display:block;margin-bottom:7px;font-size:10px;font-family:SpaceGrotesk_500Medium,Arial;color:#6E6259}.ud-search{flex:1;min-width:220px}.ud-input-wrap{display:flex;gap:9px;align-items:center;padding:0 12px;border:1px solid #DFD8CE;background:#FAF8F3;border-radius:8px;min-height:40px}.ud-input-wrap:focus-within{outline:2px solid #A8B9A5;outline-offset:1px}.ud-input-wrap input{border:0;outline:none;background:transparent;width:100%;min-width:0;padding:10px 0;color:#210C02;font:12px SpaceGrotesk_400Regular,Arial}.ud-input-wrap input::placeholder{color:#A09285}.ud-select select{min-height:40px;width:100%;border:1px solid #DFD8CE;background:#FAF8F3;border-radius:8px;padding:9px 26px 9px 11px;font:11px SpaceGrotesk_400Regular,Arial;color:#3D352D;cursor:pointer}.ud-select{min-width:150px}.ud-status-select{min-width:125px}.ud-button{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:37px;padding:9px 13px;border:1px solid #DFD8CE;background:#FAF8F3;border-radius:7px;color:#3D352D;font:11px SpaceGrotesk_500Medium,Arial;cursor:pointer;white-space:nowrap}.ud-toolbar>.ud-button{min-height:40px;padding-inline:20px}.ud-button:hover:not(:disabled){background:#F0EADF}.ud-primary{background:#C42121;color:#fff;border-color:#C42121}.ud-primary:hover:not(:disabled){background:#A91C1C}.ud-page button:disabled,.ud-page select:disabled{opacity:.45;cursor:not-allowed}.ud-page button:focus-visible,.ud-page select:focus-visible,.ud-table-scroll:focus-visible{outline:2px solid #24764D;outline-offset:3px}.ud-summary{display:flex;justify-content:space-between;align-items:center;gap:15px;padding:13px 23px;border-top:1px solid #EEE8DE;font-size:10px;color:#81756E}.ud-summary>div{display:flex;align-items:center;gap:7px}.ud-summary-dot{width:5px;height:5px;border-radius:50%;background:#73916C}.ud-clear{background:none;border:0;padding:0;color:#24764D;font:10px SpaceGrotesk_500Medium,Arial;cursor:pointer;margin-left:12px;text-decoration:underline;text-underline-offset:3px}.ud-table-scroll{overflow-x:auto;width:100%}.ud-table{width:100%;border-collapse:collapse;text-align:left;min-width:850px;font-size:12px}.ud-table th{padding:13px 18px;background:#F0EDE5;border-top:1px solid #E8E1D7;border-bottom:1px solid #E3DCCE;font:10px SpaceGrotesk_600SemiBold,Arial;color:#756B60;white-space:nowrap}.ud-table th:first-child,.ud-table td:first-child{padding-left:23px}.ud-table td{padding:16px 18px;border-bottom:1px solid #EEE8DE;vertical-align:middle}.ud-table tbody tr:hover:not(.ud-confirm-row){background:#F7F4EC}.ud-table tbody tr.ud-selected{background:#F5F1E8}.ud-account{display:flex;align-items:center;gap:11px;min-width:210px}.ud-avatar{width:33px;height:33px;border:1px solid #E4DECE;background:#EEEADF;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#786C59;font:10px SpaceGrotesk_600SemiBold,Arial;flex-shrink:0}.ud-account-name{font:12px SpaceGrotesk_600SemiBold,Arial;line-height:1.5;color:#30231B;display:flex;align-items:center;gap:7px}.ud-email{display:block;color:#94877A;font-size:10px;line-height:1.6;margin-top:2px;overflow-wrap:anywhere}.ud-you{font:8px SpaceGrotesk_500Medium,Arial;padding:2px 5px;color:#786D60;background:#EEEADF;border-radius:4px;white-space:nowrap}.ud-id{font-size:10px;color:#8F8376;font-variant-numeric:tabular-nums;letter-spacing:.5px}.ud-role{display:inline-block;font-size:10px;padding:5px 8px;border:1px solid #E5DFD1;border-radius:5px;background:#F4F1E9;color:#625B4D;white-space:nowrap}.ud-platform{display:flex;align-items:center;gap:6px;color:#8B8074;font-size:10px}.ud-status{display:inline-flex;align-items:center;gap:5px;border-radius:20px;padding:5px 8px;font:9px SpaceGrotesk_500Medium,Arial;white-space:nowrap}.ud-status>span{width:4px;height:4px;border-radius:50%;background:currentColor}.ud-active{background:#EAF1E7;color:#3E744C}.ud-suspended{background:#F8E9E4;color:#A45242}.ud-actions-column{text-align:right!important;white-space:nowrap;padding-right:23px!important}.ud-row-action{background:transparent;border:1px solid #E5D8CB;border-radius:6px;padding:7px 10px;font:10px SpaceGrotesk_500Medium,Arial;cursor:pointer}.ud-suspend{color:#AF4B39}.ud-reactivate{color:#3F774E;border-color:#C9D8C4}.ud-row-action:hover:not(:disabled){background:#F0EADF}.ud-self{font-size:9px;color:#A1968B}.ud-pagination{display:flex;justify-content:space-between;align-items:center;gap:18px;padding:16px 23px;background:#FAF8F3;font-size:10px;color:#8B8074}.ud-pagination strong{font-weight:500;color:#675C50}.ud-pagination>div{display:flex;align-items:center;gap:12px}.ud-page-number{font-size:10px}.ud-footnote{font-size:10px;line-height:1.7;color:#9A8F81;margin-top:14px!important}.ud-message{margin:0 23px 14px;padding:11px 13px;font-size:11px;border-radius:7px;line-height:1.7}.ud-error{background:#F9E9E5;color:#A54534}.ud-success{background:#ECF2E7;color:#416E47}.ud-empty{padding:45px 20px;display:flex;align-items:center;flex-direction:column;gap:10px;text-align:center}.ud-empty strong{font:14px SpaceGrotesk_600SemiBold,Arial}.ud-empty p{font-size:11px;color:#938675;line-height:1.7}.ud-table .ud-confirm-row>td{padding:0 23px;background:#F3EEE3}.ud-confirm{display:flex;justify-content:space-between;align-items:center;gap:20px;padding:17px 0}.ud-confirm strong{font:11px SpaceGrotesk_600SemiBold,Arial}.ud-confirm p{font-size:10px;line-height:1.8;color:#8B7D6D;margin-top:4px}.ud-confirm-buttons{display:flex;gap:8px;flex-shrink:0}.ud-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media(max-width:760px){.ud-heading{align-items:flex-start}.ud-heading h1{font-size:26px}.ud-heading p{font-size:11px;max-width:240px}.ud-toolbar{padding:16px;gap:12px}.ud-search{flex-basis:100%}.ud-select{flex:1;min-width:125px}.ud-status-select{min-width:110px}.ud-toolbar>.ud-button{padding-inline:17px}.ud-summary{padding:12px 16px;flex-wrap:wrap;gap:9px}.ud-table th:first-child,.ud-table td:first-child{padding-left:16px}.ud-pagination{padding:14px 16px;flex-wrap:wrap;gap:12px}.ud-pagination>div{justify-content:space-between;width:100%}.ud-message{margin-inline:16px}.ud-confirm{align-items:flex-start;flex-direction:column;gap:12px}}
`;
