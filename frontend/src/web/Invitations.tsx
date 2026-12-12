import React, { useRef, useState } from "react";
import { api } from "../api";
import { useStore } from "../store";
import {
  Empty,
  Modal,
  Notice,
  PageHeading,
  Status,
  date,
  useAdminList,
} from "./AdminUI";
type Invite = {
  id: string;
  email: string;
  name: string;
  role: string;
  organization?: string;
  status: string;
  createdAt: string;
  expiresAt: string;
  inviter: { name: string };
};
export function InviteDialog({
  role,
  organization,
  onClose,
  onSent,
}: {
  role: "admin" | "monitor";
  organization?: string;
  onClose: () => void;
  onSent: (email: string) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sending = useRef(false);
  return (
    <Modal
      title={
        role === "admin"
          ? "Invite an administrator"
          : `Invite a ${organization} officer`
      }
      subtitle="A personal email invitation. No shared passwords."
      onClose={() => {
        if (!sending.current) onClose();
      }}
    >
      <form
        className="ad-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (sending.current) return;
          sending.current = true;
          setBusy(true);
          setError("");
          try {
            await api("/api/admin/invitations", "POST", {
              name,
              email,
              role,
              ...(organization ? { organization } : {}),
            });
            onSent(email);
          } catch (e) {
            setError(
              (e as Error).message +
                " You can review delivery or resend from Invitations.",
            );
          } finally {
            sending.current = false;
            setBusy(false);
          }
        }}
      >
        <label>
          Full name
          <input
            required
            minLength={2}
            maxLength={200}
            value={name}
            disabled={busy}
            autoComplete="off"
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label>
          Email address
          <input
            required
            type="email"
            maxLength={254}
            value={email}
            disabled={busy}
            autoComplete="off"
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <p className="ad-help">
          They will receive a secure link to confirm their contact details and
          set their own password. The invitation expires in 48 hours.{" "}
          {role === "admin"
            ? "This grants Admin access, not Super Admin ownership."
            : `Their access will be restricted to ${organization}.`}
        </p>
        <Notice error={error} />
        <div className="ad-form-footer">
          <button
            className="ad-button"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button className="ad-button ad-primary" disabled={busy}>
            {busy ? "Sending invitation…" : "Send email invitation"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function Invitations({
  role,
  organization,
  embedded = false,
}: {
  role?: string;
  organization?: string;
  embedded?: boolean;
}) {
  const { user } = useStore();
  const list = useAdminList<Invite>("/api/admin/invitations", {
    role: role || "",
    organization: organization || "",
  });
  const [action, setAction] = useState<{
    invite: Invite;
    kind: "resend" | "revoke";
  }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  return (
    <>
      {!embedded && (
        <PageHeading
          title="Invitations"
          description="Track email invitations, resend a fresh link or revoke access before an invitation is accepted."
          action={
            <button
              className="ad-button"
              disabled={list.busy}
              onClick={list.refresh}
            >
              Refresh
            </button>
          }
        />
      )}
      <Notice error={list.error || error} success={success} />
      <div className="ad-panel">
        <div className="ad-panel-heading">
          <h2>Email invitations</h2>
          {embedded && (
            <button
              className="ad-button"
              disabled={list.busy}
              onClick={list.refresh}
            >
              Refresh
            </button>
          )}
        </div>
        <div className="ad-table-scroll">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Invitee</th>
                <th>Access</th>
                <th>Status</th>
                <th>Invited by</th>
                <th>Expires</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((invite) => (
                <tr key={invite.id}>
                  <td>
                    <strong>{invite.name}</strong>
                    <small>{invite.email}</small>
                  </td>
                  <td>
                    {invite.role === "admin"
                      ? "Admin"
                      : `${invite.organization} officer`}
                  </td>
                  <td>
                    <Status value={invite.status} />
                  </td>
                  <td>
                    {invite.inviter.name}
                    <small>{date(invite.createdAt)}</small>
                  </td>
                  <td>{date(invite.expiresAt)}</td>
                  <td>
                    {invite.status !== "accepted" &&
                      (invite.role !== "admin" || user?.isSuperAdmin) && (
                        <div className="ad-actions">
                          <button
                            className="ad-text-button"
                            disabled={busy}
                            onClick={() => {
                              setError("");
                              setAction({ invite, kind: "resend" });
                            }}
                          >
                            Resend
                          </button>
                          {invite.status !== "revoked" && (
                            <button
                              className="ad-text-button"
                              disabled={busy}
                              onClick={() => {
                                setError("");
                                setAction({ invite, kind: "revoke" });
                              }}
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!list.items.length && (
          <Empty
            title={list.busy ? "Loading invitations" : "No invitations yet"}
            text="Invite administrators from Administrators, or officers from Certifying bodies."
            icon="mail-outline"
          />
        )}
        {list.pagination}
      </div>
      {action && (
        <Modal
          title={
            action.kind === "resend"
              ? "Send a fresh invitation?"
              : "Revoke this invitation?"
          }
          onClose={() => {
            if (!busy) setAction(undefined);
          }}
        >
          <p>{action.invite.email}</p>
          <p className="ad-muted">
            {action.kind === "resend"
              ? "A new email will be sent. Previous invitation links will stop working; the new link expires in 48 hours."
              : "The existing link will stop working immediately. This will not create or suspend an account."}
          </p>
          <Notice error={error} />
          <div className="ad-form-footer">
            <button
              className="ad-button"
              disabled={busy}
              onClick={() => setAction(undefined)}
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
                  await api(
                    `/api/admin/invitations/${action.invite.id}/${action.kind}`,
                    "POST",
                  );
                  setSuccess(
                    action.kind === "resend"
                      ? "A fresh invitation email was sent."
                      : "Invitation revoked.",
                  );
                  setAction(undefined);
                  await list.refresh();
                } catch (e) {
                  setError((e as Error).message);
                  await list.refresh();
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy
                ? "Working…"
                : action.kind === "resend"
                  ? "Resend invitation"
                  : "Revoke invitation"}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
export function Administrators() {
  const { user, request } = useStore();
  const list = useAdminList<{
    id: string;
    name: string;
    email: string;
    status: string;
    isSuperAdmin: boolean;
  }>("/api/admin/users", { role: "admin" });
  const [invite, setInvite] = useState(false);
  const [version, setVersion] = useState(0);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");
  const [changing, setChanging] = useState<(typeof list.items)[number]>();
  const [busy, setBusy] = useState(false);
  if (!user?.isSuperAdmin)
    return <Notice error="Only Super Admin can manage administrators." />;
  return (
    <>
      <PageHeading
        title="Administrators"
        description="Keep ownership with Super Admin and invite trusted people to help manage the platform."
        action={
          <button
            className="ad-button ad-primary"
            onClick={() => setInvite(true)}
          >
            ＋ Invite administrator
          </button>
        }
      />
      <Notice error={list.error || error} success={success} />
      <div className="ad-panel">
        <div className="ad-table-scroll">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Administrator</th>
                <th>Verysure ID</th>
                <th>Access</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((account) => (
                <tr key={account.id}>
                  <td>
                    <strong>{account.name}</strong>
                    <small>{account.email}</small>
                  </td>
                  <td>{account.id}</td>
                  <td>{account.isSuperAdmin ? "Super Admin" : "Admin"}</td>
                  <td>
                    <Status value={account.status} />
                  </td>
                  <td>
                    {account.id === user.id ? (
                      "Your account"
                    ) : account.isSuperAdmin ? (
                      "Protected owner"
                    ) : (
                      <button
                        className="ad-text-button"
                        disabled={busy}
                        onClick={() => {
                          setError("");
                          setChanging(account);
                        }}
                      >
                        {account.status === "active" ? "Suspend" : "Reactivate"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {list.pagination}
      </div>
      <Invitations key={version} role="admin" embedded />
      {invite && (
        <InviteDialog
          role="admin"
          onClose={() => setInvite(false)}
          onSent={(email) => {
            setSuccess(`Invitation sent to ${email}.`);
            setInvite(false);
            setVersion((value) => value + 1);
          }}
        />
      )}
      {changing && (
        <Modal
          title={`${changing.status === "active" ? "Suspend" : "Reactivate"} administrator?`}
          onClose={() => {
            if (!busy) setChanging(undefined);
          }}
        >
          <p>
            {changing.name} · {changing.email}
          </p>
          <p className="ad-muted">
            Suspending an account ends its active sessions and prevents sign-in.
            Its records remain available.
          </p>
          <Notice error={error} />
          <div className="ad-form-footer">
            <button
              className="ad-button"
              disabled={busy}
              onClick={() => setChanging(undefined)}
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
                  await request(`/api/admin/users/${changing.id}`, "PATCH", {
                    status:
                      changing.status === "active" ? "suspended" : "active",
                  });
                  setChanging(undefined);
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
