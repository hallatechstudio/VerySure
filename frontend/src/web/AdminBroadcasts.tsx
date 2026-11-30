import React, { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { useStore } from "../store";
import { roles as roleOptions, type Role, uid } from "../domain";
import { AdminNotifications } from "./AdminOperations";
import {
  Empty,
  Info,
  ListToolbar,
  Modal,
  Notice,
  PageHeading,
  date,
  useAdminList,
} from "./AdminUI";

type Preview = {
  recipientCount: number;
  groups: { role: Role; count: number }[];
};
type Broadcast = {
  id: string;
  title: string;
  body: string;
  allUsers: boolean;
  roles: Role[];
  recipientCount: number;
  readCount: number;
  createdAt: string;
  author: { name: string };
};
const roleName = (value: Role) =>
  roleOptions.find((item) => item.value === value)?.title || value;
export function AdminBroadcasts() {
  const [tab, setTab] = useState<"compose" | "sent" | "inbox">("compose");
  const [success, setSuccess] = useState("");
  return (
    <>
      <PageHeading
        title="Notifications"
        description="Send in-app updates to selected user categories or everyone. Users receive them in their notification inbox."
      />
      <div
        className="ad-actions"
        role="tablist"
        aria-label="Notification tools"
      >
        {(
          [
            ["compose", "New notification"],
            ["sent", "Sent history"],
            ["inbox", "Your inbox"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            role="tab"
            aria-selected={tab === value}
            className={`ad-button ${tab === value ? "ad-primary" : ""}`}
            onClick={() => setTab(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <Notice success={success} />
      {tab === "compose" ? (
        <Composer
          done={(count) => {
            setSuccess(
              `Notification sent to ${count.toLocaleString()} active ${count === 1 ? "account" : "accounts"}.`,
            );
            setTab("sent");
          }}
        />
      ) : tab === "sent" ? (
        <SentHistory />
      ) : (
        <AdminNotifications embedded />
      )}
    </>
  );
}
function Composer({ done }: { done: (count: number) => void }) {
  const { request } = useStore();
  const [allUsers, setAllUsers] = useState(false);
  const [roles, setRoles] = useState<Role[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [preview, setPreview] = useState<Preview>();
  const [loading, setLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const lock = useRef(false);
  const attempt = useRef<{ signature: string; key: string } | undefined>(
    undefined,
  );
  const selection = JSON.stringify({ allUsers, roles: [...roles].sort() });
  useEffect(() => {
    let alive = true;
    setPreview(undefined);
    setPreviewError("");
    setConfirm(false);
    if (!allUsers && !roles.length) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const result = await api<Preview>(
          "/api/admin/notifications/preview",
          "POST",
          JSON.parse(selection),
        );
        if (alive) setPreview(result);
      } catch (e) {
        if (alive) setPreviewError((e as Error).message);
      } finally {
        if (alive) setLoading(false);
      }
    }, 200);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [selection]);
  async function send() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const audience = JSON.parse(selection) as {
      allUsers: boolean;
      roles: Role[];
    };
    const payload = { ...audience, title: title.trim(), body: body.trim() };
    const signature = JSON.stringify(payload);
    if (attempt.current?.signature !== signature)
      attempt.current = { signature, key: uid() };
    try {
      const result = await request<{ recipientCount: number }>(
        "/api/admin/notifications/send",
        "POST",
        { ...payload, idempotencyKey: attempt.current!.key },
      );
      done(result.recipientCount);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="ad-two-columns">
      <div className="ad-panel ad-padded">
        <form
          className="ad-form"
          onSubmit={(event) => {
            event.preventDefault();
            setError("");
            if (preview?.recipientCount && title.trim() && body.trim())
              setConfirm(true);
          }}
        >
          <h2>Write an update</h2>
          <label>
            Title
            <input
              required
              maxLength={200}
              value={title}
              disabled={busy || confirm}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label>
            Message
            <textarea
              required
              maxLength={5000}
              rows={7}
              value={body}
              disabled={busy || confirm}
              onChange={(event) => setBody(event.target.value)}
              placeholder="What should users know?"
            />
            <small>{body.length.toLocaleString()}/5,000 characters</small>
          </label>
          <fieldset
            style={{
              border: "1px solid #E6DFD2",
              borderRadius: 8,
              padding: 16,
              margin: 0,
            }}
            disabled={busy || confirm}
          >
            <legend style={{ fontSize: 12, paddingInline: 6 }}>Audience</legend>
            <label
              style={{
                flexDirection: "row",
                alignItems: "center",
                marginBottom: 14,
              }}
            >
              <input
                type="checkbox"
                style={{ width: 16 }}
                checked={allUsers}
                onChange={(event) => {
                  setAllUsers(event.target.checked);
                  setRoles([]);
                }}
              />
              Everyone — all user categories
            </label>
            <div className="ad-form-grid">
              {roleOptions.map((item) => (
                <label
                  key={item.value}
                  style={{ flexDirection: "row", alignItems: "center" }}
                >
                  <input
                    type="checkbox"
                    style={{ width: 16 }}
                    checked={allUsers || roles.includes(item.value)}
                    disabled={allUsers}
                    onChange={(event) =>
                      setRoles((previous) =>
                        event.target.checked
                          ? [...previous, item.value]
                          : previous.filter((value) => value !== item.value),
                      )
                    }
                  />
                  {item.title}
                </label>
              ))}
            </div>
          </fieldset>
          <small>
            Only active accounts receive this message. This sends an in-app
            notification; it does not send SMS, email or an operating-system
            push alert.
          </small>
          <Notice error={error || previewError} />
          {confirm ? (
            <div className="ad-help">
              <strong>
                Send “{title.trim()}” to{" "}
                {preview?.recipientCount.toLocaleString()} active accounts?
              </strong>
              <p style={{ marginTop: 8 }}>
                Delivered messages cannot be recalled. The server checks the
                active audience again when sending.
              </p>
              <div className="ad-actions" style={{ marginTop: 14 }}>
                <button
                  type="button"
                  className="ad-button ad-primary"
                  disabled={busy}
                  onClick={send}
                >
                  {busy ? "Sending…" : "Confirm & send"}
                </button>
                <button
                  type="button"
                  className="ad-button"
                  disabled={busy}
                  onClick={() => setConfirm(false)}
                >
                  Back to edit
                </button>
              </div>
            </div>
          ) : (
            <button
              className="ad-button ad-primary"
              disabled={
                loading ||
                !preview?.recipientCount ||
                !title.trim() ||
                !body.trim()
              }
            >
              Review notification
            </button>
          )}
        </form>
      </div>
      <div className="ad-panel">
        <div className="ad-panel-heading">
          <div>
            <h2>Audience & message preview</h2>
            <p>
              {loading
                ? "Counting matching accounts…"
                : preview
                  ? `${preview.recipientCount.toLocaleString()} active accounts`
                  : "Choose one or more categories"}
            </p>
          </div>
        </div>
        <div className="ad-padded">
          <div className="ad-preview-box">
            <small>IN-APP NOTIFICATION</small>
            <strong>{title || "Your notification title"}</strong>
            <p>{body || "Your message will appear here."}</p>
          </div>
        </div>
        {preview?.groups.map((group) => (
          <div className="ad-summary-row" key={group.role}>
            <strong>{roleName(group.role)}</strong>
            <span>{group.count.toLocaleString()}</span>
          </div>
        ))}
        {preview && preview.recipientCount === 0 && (
          <Empty
            title="No active recipients"
            text="Select another audience or create the required accounts first."
          />
        )}
      </div>
    </div>
  );
}
function SentHistory() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const list = useAdminList<Broadcast>("/api/admin/notifications/sent", {
    search: query,
  });
  const [selected, setSelected] = useState<Broadcast>();
  return (
    <>
      <Notice error={list.error} />
      <div className="ad-panel">
        <ListToolbar
          search={search}
          onSearch={setSearch}
          busy={list.busy}
          onSubmit={() => {
            setQuery(search);
            if (search === query) void list.refresh();
          }}
        />
        <div className="ad-table-scroll">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Notification</th>
                <th>Audience</th>
                <th>Recipients</th>
                <th>Read</th>
                <th>Sent</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.title}</strong>
                    <small>{item.author.name}</small>
                  </td>
                  <td>
                    {item.allUsers
                      ? "Everyone"
                      : item.roles.map(roleName).join(", ")}
                  </td>
                  <td>{item.recipientCount.toLocaleString()}</td>
                  <td>{item.readCount.toLocaleString()}</td>
                  <td>{date(item.createdAt)}</td>
                  <td>
                    <button
                      className="ad-text-button"
                      onClick={() => setSelected(item)}
                    >
                      View message ↗
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!list.items.length && (
          <Empty
            title={
              list.busy ? "Loading sent messages" : "No notifications sent"
            }
            text="Updates sent from this workspace appear here with their audience and read count."
            icon="notifications-outline"
          />
        )}
        {list.pagination}
      </div>
      {selected && (
        <Modal
          title={selected.title}
          subtitle="Sent notification"
          onClose={() => setSelected(undefined)}
        >
          <Info
            rows={[
              [
                "Audience",
                selected.allUsers
                  ? "Everyone"
                  : selected.roles.map(roleName).join(", "),
              ],
              ["Recipients", selected.recipientCount],
              ["Read", selected.readCount],
              ["Sent by", selected.author.name],
              ["Date", new Date(selected.createdAt).toLocaleString()],
            ]}
          />
          <p className="ad-description">{selected.body}</p>
        </Modal>
      )}
    </>
  );
}
