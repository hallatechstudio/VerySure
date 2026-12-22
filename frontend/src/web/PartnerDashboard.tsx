import React, { useEffect, useState } from "react";
import { api } from "../api";
import { useStore } from "../store";
import { Brand, C, Icon } from "../theme";
import { CompanyApplication } from "../CompanyApplication";
import { ChangePassword } from "../ChangePassword";
import { Wallet } from "../Wallet";
import {
  AdminAnalytics,
  AdminNotifications,
  AdminProfile,
} from "./AdminOperations";
import { AdminCases, AdminScans } from "./AdminRecords";
import {
  PartnerCompanies,
  PartnerProducts,
  PartnerBatches,
  PartnerCodes,
  PartnerInbox,
} from "./PartnerRecords";
import { Empty, Notice, PageHeading, Status, date } from "./AdminUI";
import { adminStyles } from "./AdminStyles";

const makerMenu = [
  ["Overview", "grid-outline"],
  ["Products", "cube-outline"],
  ["Batches", "layers-outline"],
  ["Product codes", "qr-code-outline"],
  ["Customer inbox", "chatbubbles-outline"],
  ["Wallet", "wallet-outline"],
  ["Analytics", "bar-chart-outline"],
];
const officerMenu = [
  ["Overview", "grid-outline"],
  ["Manufacturers", "business-outline"],
  ["Products", "cube-outline"],
  ["Product reports", "flag-outline"],
];
const partnerStyles = `
.pw-site{font-size:14px}.pw-site .ad-nav-item{font-size:12px;min-height:44px}.pw-site .ad-nav-group{font-size:9px}.pw-site .ad-workspace-label{font-size:10px}.pw-site .ad-table{font-size:12px}.pw-site .ad-table strong{font-size:12px}.pw-site .ad-table th{font-size:10px}.pw-site .ad-table small{font-size:10px}.pw-site .ad-button,.pw-site .ad-text-button,.pw-site .ad-search input,.pw-site .ad-toolbar select{font-size:12px}.pw-site .ad-status{font-size:10px}.pw-site .ad-page-heading p{font-size:13px;max-width:700px}.pw-site .ad-metric>span{font-size:12px}.pw-site .ad-metric>small{font-size:11px}.pw-site .ad-panel-heading p{font-size:12px}.pw-site .ad-form label{font-size:12px}.pw-site .ad-form small{font-size:11px}.pw-site .ad-muted,.pw-site .ad-help,.pw-site .ad-empty p{font-size:12px}.pw-site .ad-empty h3{font-size:14px}.pw-site .ad-info>div{font-size:12px}.pw-site .ad-pagination{font-size:11px}.pw-site .ad-summary-row strong{font-size:12px}.pw-site .ad-summary-row small{font-size:11px}.pw-site .ad-notice{font-size:12px}.pw-site .ad-modal{max-width:820px}.pw-site .ad-modal h3{font-size:14px}.pw-hero{border:1px solid #D6DFCF;border-radius:12px;padding:27px;display:flex;justify-content:space-between;align-items:center;gap:25px;background:linear-gradient(115deg,#E9EEDF,#F6F5EA)}.pw-hero h2{font-size:22px;margin:7px 0 10px}.pw-hero p{font-size:13px;color:#6A795F;max-width:650px;line-height:1.9}.pw-hero-icon{height:64px;width:64px;display:flex;align-items:center;justify-content:center;border-radius:17px;border:1px solid #CCD8C1;background:#F7F8EF;flex-shrink:0}.pw-hero .ad-actions{margin-top:17px}.pw-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}.pw-picture-grid{display:flex;flex-wrap:wrap;gap:12px}.pw-picture-grid img{width:120px;height:120px;object-fit:contain;border:1px solid #E3DBCF;border-radius:8px}.pw-step{padding:17px 21px;display:flex;align-items:center;gap:13px;border-bottom:1px solid #EEE7DB}.pw-step>span{height:26px;width:26px;display:flex;align-items:center;justify-content:center;background:#EEF0E3;border-radius:50%;color:#567346;font-size:11px;flex-shrink:0}.pw-step strong{font-size:12px;display:block}.pw-step small{font-size:11px;display:block;color:#958875;margin-top:4px}.pw-editor{display:flex;flex-direction:column;gap:18px}.pw-editor [role=button]{min-height:36px}.pw-code-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:16px}.pw-code-card{padding:16px;border:1px solid #E6DFD2;border-radius:9px;overflow-wrap:anywhere}.pw-code-card img{max-width:100%}.pw-ingredient{display:grid;grid-template-columns:2fr 1fr 1fr auto;gap:9px;align-items:end}.pw-site .ad-profile-link{font-size:11px}.pw-site .ad-profile-link small{font-size:9px}.pw-site .ad-breadcrumb{font-size:12px}.pw-site .ad-sidebar-person strong{font-size:11px}.pw-site .ad-sidebar-person small{font-size:10px}.pw-site .ad-notification p{font-size:12px}.pw-site .ad-notification small{font-size:11px}.pw-site .ad-notification h3{font-size:13px}
@media(max-width:800px){.pw-hero{padding:20px;align-items:flex-start}.pw-hero-icon{display:none}.pw-grid{grid-template-columns:1fr}.pw-ingredient{grid-template-columns:1fr 1fr}.pw-ingredient>label:first-child{grid-column:1/-1}}
`;

export function PartnerDashboard() {
  const { user, state, stats, refresh, logout, storageError } = useStore();
  const maker = user!.role === "manufacturer";
  const menu = maker ? makerMenu : officerMenu;
  const [page, setPage] = useState("Overview");
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const company = state.manufacturers.find((item) => item.id === user!.id);
  const role = maker
    ? "Manufacturer"
    : `${user!.organization || "Certifying body"} officer`;
  const unread =
    stats?.unreadNotifications ??
    state.notifications.filter((item) => !item.read).length;
  function go(next: string) {
    setPage(next);
    setOpen(false);
    setError("");
  }
  const profile = maker ? "Company & account" : "Officer profile";
  return (
    <div className="ad-site pw-site">
      <style>{adminStyles + partnerStyles}</style>
      <a className="ad-skip" href="#workspace-content">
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
          {maker
            ? "Product operations"
            : `${user!.organization || "Certifying body"} review workspace`}
        </div>
        <nav aria-label={`${role} navigation`}>
          <div className="ad-nav-group">
            {maker ? "YOUR COMPANY" : "OVERSIGHT"}
          </div>
          {menu.map(([name, icon]) => (
            <button
              key={name}
              className={`ad-nav-item ${page === name ? "ad-nav-active" : ""}`}
              aria-current={page === name ? "page" : undefined}
              onClick={() => go(name)}
            >
              <Icon
                name={icon}
                size={18}
                color={page === name ? C.green : C.muted}
              />
              {name}
            </button>
          ))}
          <div className="ad-nav-group">ACCOUNT</div>
          <button
            className={`ad-nav-item ${page === profile ? "ad-nav-active" : ""}`}
            onClick={() => go(profile)}
          >
            <Icon
              name={maker ? "business-outline" : "person-outline"}
              size={18}
              color={C.muted}
            />
            {profile}
          </button>
          <button
            className={`ad-nav-item ${page === "Notifications" ? "ad-nav-active" : ""}`}
            onClick={() => go("Notifications")}
          >
            <Icon name="notifications-outline" size={18} color={C.muted} />
            Notifications{!!unread && <small>{unread}</small>}
          </button>
        </nav>
        <div className="ad-sidebar-bottom">
          <button className="ad-nav-item" onClick={() => go(profile)}>
            <span className="ad-avatar">{user!.name.charAt(0)}</span>
            <span className="ad-sidebar-person">
              <strong>{user!.name}</strong>
              <small>{role}</small>
            </span>
          </button>
          <button
            className="ad-nav-item"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await logout();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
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
            <span>
              {maker
                ? company?.name || "Your company"
                : user!.organization || "Certifying body"}
            </span>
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
              <Icon name="refresh-outline" size={19} color={C.muted} />
            </button>
            <button
              className="ad-icon-button"
              aria-label={`Notifications, ${unread} unread`}
              onClick={() => go("Notifications")}
            >
              <Icon name="notifications-outline" size={19} color={C.muted} />
              {!!unread && <span className="ad-unread-count">{unread}</span>}
            </button>
            <span className="ad-topbar-divider" />
            <button className="ad-profile-link" onClick={() => go(profile)}>
              <span className="ad-avatar">{user!.name.charAt(0)}</span>
              <span>
                {user!.name}
                <small>{role}</small>
              </span>
            </button>
          </div>
        </header>
        <main className="ad-content" id="workspace-content">
          <Notice error={error || storageError} />
          <div className="ad-page-content" key={`${page}-${version}`}>
            {page === "Overview" ? (
              maker ? (
                <Overview maker go={go} />
              ) : (
                <OfficerOverview go={go} />
              )
            ) : page === "Manufacturers" ? (
              <PartnerCompanies />
            ) : page === "Products" || page === "Product registrations" ? (
              <PartnerProducts
                onBatches={maker ? () => go("Batches") : undefined}
              />
            ) : page === "Batches" ? (
              <PartnerBatches onWallet={() => go("Wallet")} />
            ) : page === "Product codes" ? (
              <PartnerCodes />
            ) : page === "Customer inbox" ? (
              <PartnerInbox />
            ) : page === "Product reports" ? (
              <AdminCases endpoint="/api/monitor/reports" />
            ) : page === "Scan activity" ? (
              <AdminScans endpoint="/api/monitor/verifications" />
            ) : page === "Analytics" ? (
              <AdminAnalytics />
            ) : page === "Notifications" ? (
              <AdminNotifications />
            ) : page === "Wallet" && maker ? (
              <Wallet />
            ) : (
              <>
                {maker && (
                  <>
                    <PageHeading
                      title="Company registration"
                      description="Company information, supporting documents and the certifying body’s review decision."
                    />
                    <div className="pw-editor">
                      <CompanyApplication />
                    </div>
                  </>
                )}
                <AdminProfile />
                <div className="pw-editor">
                  <ChangePassword />
                </div>
                {maker && (
                  <div className="ad-panel ad-padded">
                    <h2>Company wallet</h2>
                    <p className="ad-muted">
                      View the existing wallet and batch activation tools.
                    </p>
                    <button className="ad-button" onClick={() => go("Wallet")}>
                      Open wallet ↗
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

type Summary = {
  counts: Record<string, number>;
  latestCompanies: { id: string; name: string; category: string }[];
  latestBatches: {
    id: string;
    number: string;
    approvalStatus: string;
    createdAt: string;
    product: { name: string };
  }[];
};
function Overview({
  maker,
  go,
}: {
  maker: boolean;
  go: (page: string) => void;
}) {
  const { state, user } = useStore();
  const company = state.manufacturers.find((item) => item.id === user!.id);
  const [data, setData] = useState<Summary>();
  const [error, setError] = useState("");
  async function load() {
    setError("");
    try {
      setData(await api<Summary>("/api/workspace/overview"));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  const items = maker
    ? [
        ["Products", "products", "Registered product records", "Products"],
        [
          "Pending registrations",
          "pendingProducts",
          "Product registration verification",
          "Products",
        ],
        [
          "Eligible batches",
          "approvedBatches",
          "Paid batches approved by Admin",
          "Batches",
        ],
        [
          "Unanswered enquiries",
          "enquiries",
          "Customer conversations to reply to",
          "Customer inbox",
        ],
      ]
    : [
        [
          "Pending companies",
          "pendingCompanies",
          "Company applications to review",
          "Company applications",
        ],
        [
          "Pending registrations",
          "pendingProducts",
          "Verify product registration once",
          "Product registrations",
        ],
        [
          "Unresolved reports",
          "openReports",
          "Open or investigating",
          "Product reports",
        ],
        [
          "Flagged checks",
          "scans",
          "Fake and unknown scan results",
          "Scan activity",
        ],
      ];
  return (
    <>
      <PageHeading
        title={maker ? "Your product workspace" : "Review & oversight"}
        description={
          maker
            ? "Manage product records, manage batch activation and respond to your customers."
            : "Read registered product information and reports for your certifying body. Approvals are managed by Admin."
        }
      />
      <Notice error={error} />
      {error && (
        <button className="ad-button" onClick={load}>
          Retry overview
        </button>
      )}
      <div className="ad-metrics">
        {items.map(([label, key, detail, next]) => (
          <button key={key} className="ad-metric" onClick={() => go(next)}>
            <span>
              {label}
              <Icon name="arrow-forward-outline" size={16} color={C.muted} />
            </span>
            <strong>{data ? data.counts[key].toLocaleString() : "—"}</strong>
            <small>{detail}</small>
          </button>
        ))}
      </div>
      <div className="pw-hero">
        <div>
          <span className="ad-eyebrow">
            {maker ? "COMPANY STATUS" : "REVIEW QUEUE"}
          </span>
          <h2>
            {maker
              ? company?.status === "approved"
                ? "Ready for your next product batch"
                : company?.status === "rejected"
                  ? "Your application needs an update"
                  : "Your company is awaiting review"
              : "Start with the submissions that need you"}
          </h2>
          <p>
            {maker
              ? company?.status === "approved"
                ? "Register a product for Admin review. Save batch drafts, fund your wallet and submit paid batches for Admin approval."
                : company?.reason ||
                  "Check your registration information and supporting documents. Product and batch creation open after Admin approves your company."
              : "Check company documents and product registration details once. Rejection reasons are shared with the manufacturer."}
          </p>
          <div className="ad-actions">
            {maker && <Status value={company?.status || "pending"} />}
            <button
              className="ad-button ad-primary"
              onClick={() =>
                go(
                  maker
                    ? company?.status === "approved"
                      ? "Products"
                      : "Company & account"
                    : "Company applications",
                )
              }
            >
              {maker
                ? company?.status === "approved"
                  ? "Manage products"
                  : "View application"
                : "Review companies"}{" "}
              ↗
            </button>
            {!maker && (
              <button
                className="ad-button"
                onClick={() => go("Product registrations")}
              >
                Verify product registrations ↗
              </button>
            )}
          </div>
        </div>
        <div className="pw-hero-icon">
          <Icon
            name={maker ? "cube-outline" : "shield-checkmark-outline"}
            color={C.green}
            size={32}
          />
        </div>
      </div>
      <div className="ad-two-columns">
        <div className="ad-panel">
          <div className="ad-panel-heading">
            <div>
              <h2>
                {maker
                  ? "Latest batch submissions"
                  : "Companies awaiting review"}
              </h2>
              <p>
                {maker
                  ? "Eligibility from verified product registration"
                  : "Oldest pending applications first"}
              </p>
            </div>
            <button
              className="ad-text-button"
              onClick={() => go(maker ? "Batches" : "Company applications")}
            >
              View all ↗
            </button>
          </div>
          {!data ? (
            <Empty
              title="Loading workspace"
              text="Retrieving your current records."
            />
          ) : maker ? (
            data.latestBatches.length ? (
              data.latestBatches.map((item) => (
                <button
                  className="ad-summary-row"
                  key={item.id}
                  onClick={() => go("Batches")}
                >
                  <span>
                    <strong>{item.product.name}</strong>
                    <small>
                      {item.number} · {date(item.createdAt)}
                    </small>
                  </span>
                  <Status value={item.approvalStatus} />
                </button>
              ))
            ) : (
              <Empty
                title="No batch submissions yet"
                text="Register a product, then create your first QR batch."
                icon="layers-outline"
              />
            )
          ) : data.latestCompanies.length ? (
            data.latestCompanies.map((item) => (
              <button
                className="ad-summary-row"
                key={item.id}
                onClick={() => go("Company applications")}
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
              title="No pending companies"
              text="New manufacturer applications appear here for review."
              icon="business-outline"
            />
          )}
        </div>
        <div className="ad-panel">
          <div className="ad-panel-heading">
            <h2>
              {maker
                ? "From registration to verification"
                : "Your review responsibilities"}
            </h2>
          </div>
          {(maker
            ? [
                [
                  "Company approval",
                  "Admin reviews your company registration and supporting documents.",
                ],
                [
                  "Products & QR batches",
                  "Add accurate product details and submit a QR batch.",
                ],
                [
                  "Product registration",
                  "Admin checks product registration details against official records.",
                ],
                [
                  "Customer verification",
                  "Save a draft, pay from your wallet and submit to Admin. Approved paid codes can then be verified.",
                ],
              ]
            : [
                [
                  "Review company applications",
                  "Check registration details and supporting evidence.",
                ],
                [
                  "Verify product registrations",
                  "Confirm the product and registration number once, rather than reviewing each batch.",
                ],
                [
                  "Investigate product reports",
                  "Assign cases, record private findings and update their status.",
                ],
                [
                  "Monitor scan activity",
                  "Follow verification results and locations shared with consent.",
                ],
              ]
          ).map(([title, text], index) => (
            <div className="pw-step" key={title}>
              <span>{index + 1}</span>
              <div>
                <strong>{title}</strong>
                <small>{text}</small>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function OfficerOverview({ go }: { go: (page: string) => void }) {
  const { state, user } = useStore();
  const cards = [
    {
      title: "Manufacturers",
      count: state.manufacturers.length,
      icon: "business-outline",
    },
    { title: "Products", count: state.products.length, icon: "cube-outline" },
    {
      title: "Product reports",
      count: state.reports.filter((item) => item.status !== "resolved").length,
      icon: "flag-outline",
    },
  ];
  return (
    <>
      <PageHeading
        title={`${user?.organization || "Regulatory"} oversight`}
        description="Read product registration information and customer reports for your certifying body."
      />
      <div className="ad-metrics">
        {cards.map((card) => (
          <button
            type="button"
            className="ad-metric"
            key={card.title}
            onClick={() => go(card.title)}
            style={{ textAlign: "left", cursor: "pointer" }}
          >
            <Icon name={card.icon} color={C.red} />
            <strong>{card.count}</strong>
            <span>{card.title}</span>
          </button>
        ))}
      </div>
      <section className="ad-panel ad-padded">
        <h2>Product information and reports</h2>
        <p className="ad-muted" style={{ marginTop: 12, lineHeight: 1.8 }}>
          View relevant manufacturers, declared product details, registration
          numbers and reported concerns. Admin manages company, product and
          batch decisions. Commercial analytics, customer payment activity and
          company documents are not part of this workspace.
        </p>
        <div className="ad-actions" style={{ marginTop: 20 }}>
          <button
            className="ad-button ad-primary"
            onClick={() => go("Product reports")}
          >
            View product reports
          </button>
          <button className="ad-button" onClick={() => go("Products")}>
            View registered products
          </button>
        </div>
      </section>
    </>
  );
}
