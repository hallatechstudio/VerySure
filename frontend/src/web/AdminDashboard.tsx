import React, { useEffect, useState } from "react";
import { api } from "../api";
import { useStore } from "../store";
import { Brand, C, Icon } from "../theme";
import { UserDirectory } from "./UserDirectory";
import {
  PartnerCompanies,
  PartnerProducts,
  PartnerBatches,
} from "./PartnerRecords";
import { AdminCases, AdminScans } from "./AdminRecords";
import {
  AdminAdverts,
  AdminAnalytics,
  AdminAudit,
  AdminProfile,
} from "./AdminOperations";
import {
  Empty,
  Notice,
  PageHeading,
  Status,
  actionName,
  date,
} from "./AdminUI";
import { adminStyles } from "./AdminStyles";
import { AdminBroadcasts } from "./AdminBroadcasts";
import { AdminWallets } from "./AdminWallets";
import { CertifyingBodies } from "./CertifyingBodies";
import { Administrators, Invitations } from "./Invitations";

const menu = [
  { name: "Overview", icon: "grid-outline", group: "WORKSPACE" },
  { name: "Users", icon: "people-outline", group: "WORKSPACE" },
  { name: "Administrators", icon: "key-outline", group: "WORKSPACE" },
  { name: "Invitations", icon: "mail-outline", group: "WORKSPACE" },
  { name: "Manufacturers", icon: "business-outline", group: "WORKSPACE" },
  {
    name: "Certifying bodies",
    icon: "shield-checkmark-outline",
    group: "WORKSPACE",
  },
  { name: "Products", icon: "cube-outline", group: "OVERSIGHT" },
  { name: "Batches", icon: "layers-outline", group: "OVERSIGHT" },
  { name: "Product reports", icon: "flag-outline", group: "OVERSIGHT" },
  { name: "Verifications", icon: "scan-outline", group: "OVERSIGHT" },
  { name: "Analytics", icon: "bar-chart-outline", group: "OVERSIGHT" },
  { name: "Audit history", icon: "list-outline", group: "OVERSIGHT" },
  { name: "Adverts", icon: "megaphone-outline", group: "OPERATIONS" },
  { name: "Notifications", icon: "notifications-outline", group: "OPERATIONS" },
  { name: "Manufacturer wallets", icon: "wallet-outline", group: "OPERATIONS" },
] as const;
type Page = (typeof menu)[number]["name"] | "Your profile";

export function AdminDashboard() {
  const { user, stats, logout, refresh, storageError } = useStore();
  const [page, setPage] = useState<Page>("Overview");
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const visibleMenu = menu.filter(
    (item) => item.name !== "Administrators" || user?.isSuperAdmin,
  );
  function go(value: Page) {
    setPage(value);
    setOpen(false);
    setError("");
  }
  async function signOut() {
    setBusy(true);
    setError("");
    try {
      await logout();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!user || user.role !== "admin") return null;
  return (
    <div className="ad-site">
      <style>{adminStyles}</style>
      <a className="ad-skip" href="#admin-content">
        Skip to content
      </a>
      {open && (
        <button
          className="ad-nav-overlay"
          aria-label="Close navigation"
          onClick={() => setOpen(false)}
        />
      )}
      <aside className={`ad-sidebar ${open ? "ad-nav-open" : ""}`}>
        <div className="ad-brand">
          <Brand />
          <button
            className="ad-icon-button ad-mobile-menu"
            aria-label="Close navigation"
            onClick={() => setOpen(false)}
          >
            <Icon name="close-outline" />
          </button>
        </div>
        <div className="ad-workspace-label">
          <span className="ad-workspace-dot" />
          Administration workspace
        </div>
        <nav aria-label="Administration navigation">
          {visibleMenu.map((item, index) => (
            <React.Fragment key={item.name}>
              {(!index || visibleMenu[index - 1].group !== item.group) && (
                <div className="ad-nav-group">{item.group}</div>
              )}
              <button
                className={`ad-nav-item ${page === item.name ? "ad-nav-active" : ""}`}
                aria-current={page === item.name ? "page" : undefined}
                onClick={() => go(item.name)}
              >
                <Icon
                  name={item.icon}
                  size={18}
                  color={page === item.name ? C.green : C.muted}
                />
                <span>{item.name}</span>
                {item.name === "Product reports" && !!stats?.openReports && (
                  <small>{stats.openReports}</small>
                )}
              </button>
            </React.Fragment>
          ))}
        </nav>
        <div className="ad-sidebar-bottom">
          <button className="ad-nav-item" onClick={() => go("Your profile")}>
            <span className="ad-avatar">
              {user.name
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((value) => value[0])
                .join("")}
            </span>
            <span className="ad-sidebar-person">
              <strong>{user.name}</strong>
              <small>{user.isSuperAdmin ? "Super Admin" : "Admin"}</small>
            </span>
          </button>
          <button className="ad-nav-item" disabled={busy} onClick={signOut}>
            <Icon name="log-out-outline" size={18} color={C.muted} />
            Sign out
          </button>
        </div>
      </aside>
      <div className="ad-main">
        <header className="ad-topbar">
          <div className="ad-breadcrumb">
            <button
              className="ad-icon-button ad-mobile-menu"
              aria-label="Open navigation"
              aria-expanded={open}
              onClick={() => setOpen(true)}
            >
              <Icon name="menu-outline" />
            </button>
            <span>Administration</span>
            <i>/</i>
            <strong>{page}</strong>
          </div>
          <div className="ad-topbar-actions">
            <button
              className="ad-icon-button"
              aria-label="Refresh current page"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await refresh();
                  setVersion((value) => value + 1);
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Icon name="refresh-outline" size={18} color={C.muted} />
            </button>
            <span className="ad-topbar-divider" />
            <button
              className="ad-profile-link"
              onClick={() => go("Your profile")}
            >
              <span className="ad-avatar">{user.name.charAt(0)}</span>
              <span>
                {user.name}
                <small>
                  {user.isSuperAdmin ? "Super Admin" : "Administrator"}
                </small>
              </span>
            </button>
          </div>
        </header>
        <main className="ad-content" id="admin-content">
          <Notice error={error || storageError} />
          <div key={`${page}-${version}`} className="ad-page-content">
            {page === "Overview" ? (
              <Overview go={go} />
            ) : page === "Users" ? (
              <UserDirectory />
            ) : page === "Administrators" ? (
              <Administrators />
            ) : page === "Invitations" ? (
              <Invitations />
            ) : page === "Manufacturers" ? (
              <PartnerCompanies />
            ) : page === "Certifying bodies" ? (
              <CertifyingBodies />
            ) : page === "Products" ? (
              <PartnerProducts />
            ) : page === "Batches" ? (
              <PartnerBatches onWallet={() => go("Manufacturer wallets")} />
            ) : page === "Product reports" ? (
              <AdminCases />
            ) : page === "Verifications" ? (
              <AdminScans />
            ) : page === "Analytics" ? (
              <AdminAnalytics />
            ) : page === "Audit history" ? (
              <AdminAudit />
            ) : page === "Adverts" ? (
              <AdminAdverts />
            ) : page === "Notifications" ? (
              <AdminBroadcasts />
            ) : page === "Manufacturer wallets" ? (
              <AdminWallets />
            ) : (
              <AdminProfile />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
type Summary = {
  counts: {
    users: number;
    activeUsers: number;
    officers: number;
    manufacturers: number;
    pendingCompanies: number;
    approvedCompanies: number;
    products: number;
    batches: number;
    pendingBatches: number;
    scans: number;
    reports: number;
    openReports: number;
  };
  audit: {
    id: string;
    action: string;
    actor: { name: string };
    createdAt: string;
  }[];
  latestCompanies: { id: string; name: string; category: string }[];
  latestReports: {
    id: string;
    product: string;
    status: string;
    createdAt: string;
  }[];
};
function Overview({ go }: { go: (page: Page) => void }) {
  const [data, setData] = useState<Summary>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true);
    setError("");
    try {
      setData(await api<Summary>("/api/admin/overview"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  return (
    <>
      <PageHeading
        title="Platform overview"
        description="A current view of account access, product records and review activity."
        action={
          <button
            className="ad-button ad-primary"
            onClick={() => go("Certifying bodies")}
          >
            Manage Certifying bodies ↗
          </button>
        }
      />
      <Notice error={error} />
      {error && (
        <button className="ad-button" disabled={busy} onClick={load}>
          Retry overview
        </button>
      )}
      {!data && !error && (
        <div className="ad-panel">
          <Empty
            title="Loading overview"
            text="Retrieving the current platform totals."
          />
        </div>
      )}
      {data && (
        <>
          <div className="ad-metrics">
            {[
              {
                title: "User accounts",
                value: data.counts.users,
                detail: `${data.counts.activeUsers} active accounts`,
                icon: "people-outline",
                page: "Users" as Page,
              },
              {
                title: "Manufacturers",
                value: data.counts.manufacturers,
                detail: `${data.counts.pendingCompanies} awaiting review`,
                icon: "business-outline",
                page: "Manufacturers" as Page,
              },
              {
                title: "Product checks",
                value: data.counts.scans,
                detail: `${data.counts.products} registered products`,
                icon: "scan-outline",
                page: "Verifications" as Page,
              },
              {
                title: "Unresolved reports",
                value: data.counts.openReports,
                detail: `${data.counts.reports} reports received`,
                icon: "flag-outline",
                page: "Product reports" as Page,
              },
            ].map((item) => (
              <button
                key={item.title}
                className="ad-metric"
                onClick={() => go(item.page)}
              >
                <span>
                  {item.title}
                  <Icon name={item.icon} size={18} color={C.muted} />
                </span>
                <strong>{item.value.toLocaleString()}</strong>
                <small>{item.detail}</small>
              </button>
            ))}
          </div>
          {(!data.counts.officers ||
            !data.counts.manufacturers ||
            !data.counts.products) && (
            <div className="ad-onboarding">
              <div>
                <span className="ad-eyebrow">WORKSPACE SETUP</span>
                <h2>Build the first real product journey</h2>
                <p>
                  Start with access, then let company registrations and product
                  activity populate the platform.
                </p>
              </div>
              <div className="ad-checklist">
                {[
                  {
                    title: "Create a certifying-body officer",
                    done: data.counts.officers > 0,
                    text: "Give an authorised reviewer access to applications and QR batches.",
                    page: "Certifying bodies" as Page,
                  },
                  {
                    title: "Receive a company application",
                    done: data.counts.manufacturers > 0,
                    text: "Businesses register themselves on the public website.",
                    page: "Manufacturers" as Page,
                  },
                  {
                    title: "Review and register a product",
                    done: data.counts.products > 0,
                    text: "Approved businesses add products and submit their QR batches.",
                    page: "Manufacturers" as Page,
                  },
                ].map((item, index) => (
                  <button key={item.title} onClick={() => go(item.page)}>
                    <span
                      className={
                        item.done ? "ad-check-done" : "ad-check-number"
                      }
                    >
                      {item.done ? "✓" : index + 1}
                    </span>
                    <span>
                      <strong>{item.title}</strong>
                      <small>{item.text}</small>
                    </span>
                    <span aria-hidden="true">↗</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="ad-two-columns">
            <div className="ad-panel">
              <div className="ad-panel-heading">
                <div>
                  <h2>Company applications</h2>
                  <p>Awaiting certifying-body review</p>
                </div>
                <button
                  className="ad-text-button"
                  onClick={() => go("Manufacturers")}
                >
                  View all ↗
                </button>
              </div>
              {data.latestCompanies.length ? (
                data.latestCompanies.map((item) => (
                  <button
                    className="ad-summary-row"
                    key={item.id}
                    onClick={() => go("Manufacturers")}
                  >
                    <span>
                      <strong>{item.name}</strong>
                      <small>{item.category}</small>
                    </span>
                    <Status value="pending" />
                  </button>
                ))
              ) : (
                <Empty
                  title="No applications awaiting review"
                  text="New company applications appear here when submitted."
                  icon="business-outline"
                />
              )}
            </div>
            <div className="ad-panel">
              <div className="ad-panel-heading">
                <div>
                  <h2>Reports needing attention</h2>
                  <p>Open and investigating cases</p>
                </div>
                <button
                  className="ad-text-button"
                  onClick={() => go("Product reports")}
                >
                  View all ↗
                </button>
              </div>
              {data.latestReports.length ? (
                data.latestReports.map((item) => (
                  <button
                    className="ad-summary-row"
                    key={item.id}
                    onClick={() => go("Product reports")}
                  >
                    <span>
                      <strong>{item.product}</strong>
                      <small>{date(item.createdAt)}</small>
                    </span>
                    <Status value={item.status} />
                  </button>
                ))
              ) : (
                <Empty
                  title="No unresolved reports"
                  text="Product concerns submitted through the app appear here."
                  icon="flag-outline"
                />
              )}
            </div>
          </div>
          <div className="ad-panel">
            <div className="ad-panel-heading">
              <div>
                <h2>Recent administrative activity</h2>
                <p>Recorded actions across the workspace</p>
              </div>
              <button
                className="ad-text-button"
                onClick={() => go("Audit history")}
              >
                Audit history ↗
              </button>
            </div>
            {data.audit.length ? (
              <div className="ad-table-scroll">
                <table className="ad-table">
                  <thead>
                    <tr>
                      <th>Action</th>
                      <th>Performed by</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.audit.map((item) => (
                      <tr key={item.id}>
                        <td>{actionName(item.action)}</td>
                        <td>{item.actor.name}</td>
                        <td>{date(item.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty
                title="No administrative activity yet"
                text="Account changes and review actions create an audit trail here."
                icon="list-outline"
              />
            )}
          </div>
        </>
      )}
    </>
  );
}
