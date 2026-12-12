import React, { useEffect, useState } from "react";
import { api } from "../api";
import { useStore } from "../store";
import { ReportPhoto } from "../ReportPhoto";
import { type Notification } from "../domain";
import {
  Empty,
  Info,
  ListToolbar,
  Modal,
  Notice,
  PageHeading,
  Status,
  actionName,
  date,
  exportCsv,
  useAdminList,
} from "./AdminUI";

type Advert = {
  id: string;
  title: string;
  body: string;
  active: boolean;
  createdAt: string;
  photoId?: string;
  photo?: string;
};
export function AdminAdverts() {
  const { request } = useStore();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const list = useAdminList<Advert>("/api/admin/adverts", {
    search: query,
    status,
  });
  const [editing, setEditing] = useState<Advert | "new">();
  const [form, setForm] = useState<{
    title: string;
    body: string;
    photoId: string | null;
  }>({ title: "", body: "", photoId: null });
  const [photo, setPhoto] = useState("");
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [toggling, setToggling] = useState<Advert>();
  function edit(item: Advert | "new") {
    setEditing(item);
    setError("");
    setPhoto(item === "new" ? "" : item.photo || "");
    setForm(
      item === "new"
        ? { title: "", body: "", photoId: null }
        : { title: item.title, body: item.body, photoId: item.photoId || null },
    );
  }
  return (
    <>
      <PageHeading
        title="Adverts"
        description="Publish and manage the adverts shown in the app."
        action={
          <button className="ad-button ad-primary" onClick={() => edit("new")}>
            ＋ New advert
          </button>
        }
      />
      <Notice error={list.error} success={success} />
      <div className="ad-panel">
        <ListToolbar
          search={search}
          onSearch={setSearch}
          onSubmit={() => {
            setQuery(search);
            if (search === query) void list.refresh();
          }}
          busy={list.busy}
        >
          <select
            aria-label="Advert visibility"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">All adverts</option>
            <option value="active">Published</option>
            <option value="inactive">Hidden</option>
          </select>
        </ListToolbar>
        <div className="ad-table-scroll">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Advert</th>
                <th>Visibility</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.title}</strong>
                    <small className="ad-truncate">{item.body}</small>
                    {item.photo && <small>Picture attached</small>}
                  </td>
                  <td>
                    <Status value={item.active ? "published" : "hidden"} />
                  </td>
                  <td>{date(item.createdAt)}</td>
                  <td>
                    <div className="ad-actions">
                      <button
                        className="ad-text-button"
                        onClick={() => edit(item)}
                      >
                        Edit
                      </button>
                      <button
                        className="ad-text-button"
                        onClick={() => {
                          setToggling(item);
                          setError("");
                        }}
                      >
                        {item.active ? "Hide" : "Publish"}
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
            title={list.busy ? "Loading adverts" : "No adverts in this view"}
            text="Create an advert when you have something to publish. No sample adverts are added automatically."
            icon="megaphone-outline"
            action={
              <button className="ad-button" onClick={() => edit("new")}>
                Create advert
              </button>
            }
          />
        )}
        {list.pagination}
      </div>
      {editing && (
        <Modal
          title={editing === "new" ? "Create an advert" : "Edit advert"}
          subtitle={
            editing === "new"
              ? "Publishing makes this advert visible in the app."
              : "Changes are saved to the existing advert."
          }
          onClose={() => {
            if (!busy && !uploading) setEditing(undefined);
          }}
        >
          <form
            className="ad-form"
            onSubmit={async (event) => {
              event.preventDefault();
              if (uploading) return;
              setBusy(true);
              setError("");
              try {
                await request(
                  editing === "new"
                    ? "/api/admin/adverts"
                    : `/api/admin/adverts/${editing.id}`,
                  editing === "new" ? "POST" : "PATCH",
                  form,
                );
                setSuccess(
                  editing === "new" ? "Advert published." : "Advert updated.",
                );
                setEditing(undefined);
                await list.refresh();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Title
              <input
                required
                maxLength={200}
                value={form.title}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    title: event.target.value,
                  }))
                }
              />
            </label>
            <label>
              Message
              <textarea
                required
                rows={6}
                maxLength={5000}
                value={form.body}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    body: event.target.value,
                  }))
                }
              />
            </label>
            <label>
              Advert picture (optional)
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={busy || uploading}
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  if (
                    !["image/png", "image/jpeg", "image/webp"].includes(
                      file.type,
                    ) ||
                    file.size > 5 * 1024 * 1024
                  ) {
                    setError("Choose a PNG, JPEG or WebP picture up to 5 MB.");
                    return;
                  }
                  setUploading(true);
                  setError("");
                  try {
                    const data = new FormData();
                    data.append("file", file);
                    const result = await api<{ photoId: string; url: string }>(
                      "/api/photos",
                      "POST",
                      data,
                    );
                    setForm((previous) => ({
                      ...previous,
                      photoId: result.photoId,
                    }));
                    setPhoto(result.url);
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setUploading(false);
                  }
                }}
              />
              <small>
                PNG, JPEG or WebP, up to 5 MB. Upload a replacement to change
                the current picture.
              </small>
            </label>
            {uploading && <p className="ad-muted">Uploading picture…</p>}
            {!!photo && (
              <>
                <ReportPhoto
                  uri={photo}
                  product={form.title || "Advert preview"}
                />
                <button
                  type="button"
                  className="ad-text-button"
                  disabled={busy || uploading}
                  onClick={() => {
                    setPhoto("");
                    setForm((previous) => ({ ...previous, photoId: null }));
                  }}
                >
                  Remove picture
                </button>
              </>
            )}
            <div className="ad-preview-box">
              <small>PREVIEW</small>
              <strong>{form.title || "Your advert title"}</strong>
              <p>{form.body || "Your message will appear here."}</p>
            </div>
            <Notice error={error} />
            <div className="ad-form-footer">
              <button
                type="button"
                className="ad-button"
                disabled={busy || uploading}
                onClick={() => setEditing(undefined)}
              >
                Cancel
              </button>
              <button
                className="ad-button ad-primary"
                disabled={busy || uploading}
              >
                {busy
                  ? "Saving…"
                  : editing === "new"
                    ? "Publish advert"
                    : "Save changes"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {toggling && (
        <Modal
          title={toggling.active ? "Hide this advert" : "Publish this advert"}
          onClose={() => {
            if (!busy) setToggling(undefined);
          }}
        >
          <p>
            <strong>{toggling.title}</strong> will{" "}
            {toggling.active
              ? "no longer appear in the app."
              : "be visible in the app."}
          </p>
          <Notice error={error} />
          <div className="ad-form-footer">
            <button
              className="ad-button"
              disabled={busy}
              onClick={() => setToggling(undefined)}
            >
              Cancel
            </button>
            <button
              className="ad-button ad-primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await request(`/api/admin/adverts/${toggling.id}`, "PATCH", {
                    active: !toggling.active,
                  });
                  setToggling(undefined);
                  await list.refresh();
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Confirm
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

type Analytics = {
  days: number;
  scans: number;
  products: number;
  locations: number;
  verdicts: { verdict: string; _count: number }[];
  batches: { approvalStatus: string; _count: number }[];
  reports: { status: string; _count: number }[];
  daily: { day: string; count: number }[];
};
export function AdminAnalytics() {
  const { user } = useStore();
  const manufacturer = user?.role === "manufacturer";
  const [days, setDays] = useState("30");
  const [data, setData] = useState<Analytics>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true);
    setError("");
    try {
      setData(await api<Analytics>(`/api/analytics?days=${days}`));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void load();
  }, [days]);
  return (
    <>
      <PageHeading
        title="Analytics"
        description={
          manufacturer
            ? "Verification and batch activity for your company's products. Export the current results for your records."
            : "Platform activity from recorded data, with reports you can export."
        }
        action={
          <div className="ad-actions">
            <select
              aria-label="Analytics period"
              className="ad-select"
              value={days}
              disabled={busy}
              onChange={(event) => setDays(event.target.value)}
            >
              {["7", "30", "90"].map((value) => (
                <option key={value} value={value}>
                  Last {value} days
                </option>
              ))}
            </select>
            <button className="ad-button" disabled={busy} onClick={load}>
              Refresh
            </button>
            <button
              className="ad-button"
              disabled={!data || busy || !!error}
              onClick={() => {
                if (data)
                  exportCsv("verysure-analytics.csv", [
                    ["Period in days", data.days],
                    ["Scans", data.scans],
                    ["Scans with location", data.locations],
                    ["Products all time", data.products],
                    ...data.verdicts.map((item) => [item.verdict, item._count]),
                    ...data.reports.map((item) => [
                      `Report ${item.status}`,
                      item._count,
                    ]),
                    ...data.batches.map((item) => [
                      `Batch ${item.approvalStatus} all time`,
                      item._count,
                    ]),
                    ["UTC date", "Scans"],
                    ...data.daily.map((item) => [item.day, item.count]),
                  ]);
              }}
            >
              Export CSV ↗
            </button>
          </div>
        }
      />
      <Notice error={error} />
      {data && (
        <>
          <div className="ad-metrics">
            {[
              ["Product checks", data.scans],
              ["Location shared", data.locations],
              ["Products all time", data.products],
              [
                manufacturer ? "Batches all time" : "Reports in period",
                manufacturer
                  ? data.batches.reduce((sum, item) => sum + item._count, 0)
                  : data.reports.reduce((sum, item) => sum + item._count, 0),
              ],
            ].map(([label, count]) => (
              <div className="ad-metric" key={label}>
                <span>{label}</span>
                <strong>{count.toLocaleString()}</strong>
                <small>
                  {label === "Products all time" || label === "Batches all time"
                    ? "All registered records"
                    : `Last ${data.days} days`}
                </small>
              </div>
            ))}
          </div>
          <div className="ad-panel">
            <div className="ad-panel-heading">
              <div>
                <h2>Verification activity</h2>
                <p>Daily scan totals using UTC dates.</p>
              </div>
            </div>
            {data.daily.length ? (
              <div className="ad-chart">
                {data.daily.map((item) => (
                  <div className="ad-chart-row" key={item.day}>
                    <span>{item.day}</span>
                    <div>
                      <i
                        style={{
                          width: `${Math.max(1, (item.count / Math.max(...data.daily.map((row) => row.count))) * 100)}%`,
                        }}
                      />
                    </div>
                    <strong>{item.count}</strong>
                  </div>
                ))}
              </div>
            ) : (
              <Empty
                title="No activity in this period"
                text="Scan activity will appear after people start checking product codes."
                icon="bar-chart-outline"
              />
            )}
          </div>
          <div className="ad-two-columns">
            <div className="ad-panel">
              <div className="ad-panel-heading">
                <h2>Verification results</h2>
              </div>
              <table className="ad-table">
                <thead>
                  <tr>
                    <th>Result</th>
                    <th>Checks</th>
                  </tr>
                </thead>
                <tbody>
                  {["GENUINE", "FAKE", "UNKNOWN"].map((value) => (
                    <tr key={value}>
                      <td>
                        <Status value={value} />
                      </td>
                      <td>
                        {data.verdicts.find((item) => item.verdict === value)
                          ?._count || 0}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="ad-panel">
              <div className="ad-panel-heading">
                <h2>
                  {manufacturer
                    ? "Batch approval status"
                    : "Review and investigation"}
                </h2>
              </div>
              <table className="ad-table">
                <thead>
                  <tr>
                    <th>Record</th>
                    <th>Status</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {data.batches.map((item) => (
                    <tr key={`batch-${item.approvalStatus}`}>
                      <td>Batch · all time</td>
                      <td>
                        <Status value={item.approvalStatus} />
                      </td>
                      <td>{item._count}</td>
                    </tr>
                  ))}
                  {data.reports.map((item) => (
                    <tr key={`report-${item.status}`}>
                      <td>Report · selected period</td>
                      <td>
                        <Status value={item.status} />
                      </td>
                      <td>{item._count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!data.batches.length && !data.reports.length && (
                <Empty
                  title="No records yet"
                  text="Batch decisions and report activity will appear here."
                />
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}

type Audit = {
  id: string;
  action: string;
  actorId: string;
  actor: { name: string };
  targetId: string;
  createdAt: string;
  details?: Record<string, unknown>;
};
export function AdminAudit() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const list = useAdminList<Audit>("/api/admin/audit", { search: query });
  const [selected, setSelected] = useState<Audit>();
  return (
    <>
      <PageHeading
        title="Audit history"
        description="Recorded account changes, review decisions and administrative actions."
        action={
          <button
            className="ad-button"
            disabled={list.busy || !list.items.length}
            onClick={() =>
              exportCsv("verysure-audit-page.csv", [
                ["Action", "Actor", "Account ID", "Record", "Date"],
                ...list.items.map((item) => [
                  actionName(item.action),
                  item.actor.name,
                  item.actorId,
                  item.targetId,
                  item.createdAt,
                ]),
              ])
            }
          >
            Export this page ↗
          </button>
        }
      />
      <Notice error={list.error} />
      <div className="ad-panel">
        <ListToolbar
          search={search}
          onSearch={setSearch}
          onSubmit={() => {
            setQuery(search);
            if (search === query) void list.refresh();
          }}
          busy={list.busy}
        />
        <div className="ad-table-scroll">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Action</th>
                <th>Performed by</th>
                <th>Record</th>
                <th>Date</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{actionName(item.action)}</strong>
                  </td>
                  <td>
                    {item.actor.name}
                    <small>{item.actorId}</small>
                  </td>
                  <td>
                    <span className="ad-code">{item.targetId}</span>
                  </td>
                  <td>{date(item.createdAt)}</td>
                  <td>
                    <button
                      className="ad-text-button"
                      onClick={() => setSelected(item)}
                    >
                      View ↗
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!list.items.length && (
          <Empty
            title={list.busy ? "Loading history" : "No matching audit records"}
            text="Administrative actions will be recorded here as the platform is used."
            icon="list-outline"
          />
        )}
        {list.pagination}
      </div>
      {selected && (
        <Modal
          title={actionName(selected.action)}
          subtitle="Audit record"
          onClose={() => setSelected(undefined)}
        >
          <Info
            rows={[
              ["Performed by", selected.actor.name],
              ["Account ID", selected.actorId],
              ["Record", selected.targetId],
              ["Date", new Date(selected.createdAt).toLocaleString()],
            ]}
          />
          {selected.details && (
            <Info
              rows={Object.entries(selected.details).map(([key, value]) => [
                key.replaceAll(/([A-Z])/g, " $1"),
                typeof value === "object"
                  ? JSON.stringify(value)
                  : String(value),
              ])}
            />
          )}
        </Modal>
      )}
    </>
  );
}

export function AdminProfile() {
  const { user, request } = useStore();
  const [form, setForm] = useState({
    name: user!.name,
    phone: user!.phone,
    address: user!.address,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  return (
    <>
      <PageHeading
        title="Your profile"
        description="Keep your account contact information up to date."
      />
      <div className="ad-two-columns">
        <div className="ad-panel ad-padded">
          <form
            className="ad-form"
            onSubmit={async (event) => {
              event.preventDefault();
              setBusy(true);
              setError("");
              setSuccess("");
              try {
                await request("/api/profile", "PATCH", form);
                setSuccess("Profile updated.");
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Full name
              <input
                required
                maxLength={200}
                value={form.name}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    name: event.target.value,
                  }))
                }
              />
            </label>
            <label>
              Phone number
              <input
                required
                type="tel"
                value={form.phone}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    phone: event.target.value,
                  }))
                }
              />
            </label>
            <label>
              Address
              <textarea
                required
                maxLength={500}
                value={form.address}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    address: event.target.value,
                  }))
                }
              />
            </label>
            <Notice error={error} success={success} />
            <button className="ad-button ad-primary" disabled={busy}>
              {busy ? "Saving…" : "Save profile"}
            </button>
          </form>
        </div>
        <div className="ad-panel ad-padded">
          <h2>Account details</h2>
          <Info
            rows={[
              [
                "Role",
                user!.role === "monitor"
                  ? "certifying body officer"
                  : user!.role === "manufacturer"
                    ? "Manufacturer"
                    : "Admin",
              ],
              ["Email", user!.email],
              ["Verysure ID", user!.id],
              ["Status", <Status value={user!.status} />],
            ]}
          />
          <p className="ad-help">
            Role and sign-in email cannot be changed from this form.
          </p>
        </div>
      </div>
    </>
  );
}
export function AdminNotifications({
  embedded = false,
}: {
  embedded?: boolean;
}) {
  const { request, stats } = useStore();
  const list = useAdminList<Notification>("/api/notifications");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function read(id?: string) {
    setBusy(true);
    setError("");
    try {
      await request(
        "/api/notifications/read",
        "POST",
        id ? { id } : { all: true },
      );
      await list.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {!embedded && (
        <PageHeading
          title="Notifications"
          description="Updates about account access, product reports and platform activity."
          action={
            <button
              className="ad-button"
              disabled={busy || !stats?.unreadNotifications}
              onClick={() => read()}
            >
              Mark all as read
            </button>
          }
        />
      )}
      {embedded && (
        <div className="ad-actions">
          <button
            className="ad-button"
            disabled={busy || !stats?.unreadNotifications}
            onClick={() => read()}
          >
            Mark all as read
          </button>
        </div>
      )}
      <Notice error={error || list.error} />
      <div className="ad-panel">
        {list.items.length ? (
          list.items.map((item) => (
            <article
              className={`ad-notification ${item.read ? "" : "ad-unread"}`}
              key={item.id}
            >
              <span className="ad-notification-dot" />
              <div>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
                <small>{new Date(item.date).toLocaleString()}</small>
              </div>
              {!item.read && (
                <button
                  className="ad-text-button"
                  disabled={busy}
                  onClick={() => read(item.id)}
                >
                  Mark read
                </button>
              )}
            </article>
          ))
        ) : (
          <Empty
            title={list.busy ? "Loading notifications" : "You're up to date"}
            text={
              list.busy
                ? "Retrieving your notification inbox."
                : "New activity notifications will appear here."
            }
            icon="notifications-outline"
          />
        )}
        {list.pagination}
      </div>
    </>
  );
}
