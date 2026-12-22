import { InviteDialog, Invitations } from "./Invitations";
import React, { useEffect, useState } from "react";
import { api } from "../api";
import { useStore } from "../store";
import { ReportPhoto } from "../ReportPhoto";
import { roles, verificationLabel, type Report } from "../domain";
import {
  Empty,
  Info,
  ListToolbar,
  Modal,
  Notice,
  PageHeading,
  Status,
  date,
  useAdminList,
} from "./AdminUI";

type Company = {
  id: string;
  name: string;
  rc: string;
  category: string;
  agency: string;
  status: string;
  approval?: string;
  reason?: string;
  documents: string[];
  _count: { products: number };
  user: {
    name: string;
    email: string;
    phone: string;
    address: string;
    status: string;
    createdAt: string;
  };
};
export function AdminCompanies() {
  const { request } = useStore();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const list = useAdminList<Company>("/api/admin/manufacturers", {
    search: query,
    status,
  });
  const [selected, setSelected] = useState<string>();
  const company = list.items.find((item) => item.id === selected);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <PageHeading
        title="Manufacturers"
        description="Company applications, registration information and review status."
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
        >
          <select
            aria-label="Company status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">All review statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
        </ListToolbar>
        <div className="ad-table-scroll">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Company</th>
                <th>RC number</th>
                <th>Products</th>
                <th>Review</th>
                <th>Account</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.name}</strong>
                    <small>{item.category}</small>
                  </td>
                  <td>{item.rc}</td>
                  <td>{item._count.products}</td>
                  <td>
                    <Status value={item.status} />
                  </td>
                  <td>
                    <Status value={item.user.status} />
                  </td>
                  <td>
                    <button
                      className="ad-text-button"
                      onClick={() => {
                        setSelected(item.id);
                        setConfirm(false);
                        setError("");
                      }}
                    >
                      View company ↗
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
              list.busy ? "Loading companies" : "No companies in this view"
            }
            text="Company registrations will appear here after businesses submit their applications."
            icon="business-outline"
          />
        )}
        {list.pagination}
      </div>
      {company && (
        <Modal
          title={company.name}
          subtitle="Company registration"
          onClose={() => {
            if (!busy) setSelected(undefined);
          }}
        >
          <Info
            rows={[
              ["Review status", <Status value={company.status} />],
              ["RC number", company.rc],
              ["Category", company.category],
              ["Agency", company.agency],
              ["Approval number", company.approval],
              ["Contact", company.user.name],
              ["Email", company.user.email],
              ["Phone", company.user.phone],
              ["Address", company.user.address],
              ["Joined", date(company.user.createdAt)],
            ]}
          />
          {!!company.reason && (
            <div className="ad-notice">Review feedback: {company.reason}</div>
          )}
          <h3>Supporting documents</h3>
          {company.documents.length ? (
            company.documents.map((uri, index) => (
              <ReportPhoto
                key={index}
                uri={uri}
                product={`${company.name} supporting document`}
                onRefresh={list.refresh}
              />
            ))
          ) : (
            <p className="ad-muted">
              No supporting pictures have been submitted.
            </p>
          )}
          <div className="ad-help">
            Admin reviews company applications, product registrations and paid
            batch submissions. Account access is managed from Users.
          </div>
          {company.status !== "pending" && (
            <div className="ad-section">
              <h3>Request another review</h3>
              <p className="ad-muted">
                Return this company to pending review. Its product operations
                will be restricted until it is approved again.
              </p>
              {confirm ? (
                <div className="ad-actions">
                  <button
                    className="ad-button"
                    disabled={busy}
                    onClick={() => setConfirm(false)}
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
                        await request(
                          `/api/admin/manufacturers/${company.id}`,
                          "PATCH",
                          { status: "pending" },
                        );
                        await list.refresh();
                        setSelected(undefined);
                      } catch (e) {
                        setError((e as Error).message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Confirm re-review
                  </button>
                </div>
              ) : (
                <button className="ad-button" onClick={() => setConfirm(true)}>
                  Return to pending review
                </button>
              )}
            </div>
          )}
          <Notice error={error} />
        </Modal>
      )}
    </>
  );
}

type Officer = {
  id: string;
  name: string;
  email: string;
  phone: string;
  status: string;
  createdAt: string;
  mustChangePassword?: boolean;
};
export function AdminOfficers({ body = "NAFDAC" }: { body?: string }) {
  const { request } = useStore();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const list = useAdminList<Officer>("/api/admin/users", {
    search: query,
    role: "monitor",
    organization: body,
    status,
  });
  const [open, setOpen] = useState(false);
  const [invitationVersion, setInvitationVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [changing, setChanging] = useState<Officer>();
  function create() {
    setOpen(true);
  }
  return (
    <>
      <PageHeading
        title={`${body} officers`}
        description="Invite officers by email and manage their access to this review workspace."
        action={
          <button className="ad-button ad-primary" onClick={create}>
            ＋ Invite officer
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
            aria-label="Officer status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">All account statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </ListToolbar>
        <div className="ad-table-scroll">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Officer</th>
                <th>Verysure ID</th>
                <th>Phone</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.name}</strong>
                    <small>{item.email}</small>
                  </td>
                  <td>{item.id}</td>
                  <td>{item.phone}</td>
                  <td>
                    <Status value={item.status} />
                    {item.status === "active" && item.mustChangePassword && (
                      <small>Password setup required</small>
                    )}
                  </td>
                  <td>
                    <button
                      className="ad-text-button"
                      onClick={() => {
                        setChanging(item);
                        setError("");
                      }}
                    >
                      {item.status === "active" ? "Suspend" : "Reactivate"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!list.items.length && (
          <Empty
            title={list.busy ? "Loading officers" : "No officers in this view"}
            text="Invite an officer to review company applications and QR batches."
            icon="shield-checkmark-outline"
            action={
              <button className="ad-button" onClick={create}>
                Invite officer
              </button>
            }
          />
        )}
        {list.pagination}
      </div>
      <Invitations
        key={invitationVersion}
        role="monitor"
        organization={body}
        embedded
      />
      {open && (
        <InviteDialog
          role="monitor"
          organization={body}
          onClose={() => setOpen(false)}
          onSent={(email) => {
            setSuccess(
              `Invitation sent to ${email}. The officer will choose their own password.`,
            );
            setOpen(false);
            setInvitationVersion((value) => value + 1);
          }}
        />
      )}
      {changing && (
        <Modal
          title={
            changing.status === "active"
              ? "Suspend officer access"
              : "Reactivate officer access"
          }
          onClose={() => {
            if (!busy) setChanging(undefined);
          }}
        >
          <p>
            {changing.status === "active"
              ? `${changing.name} will be signed out and will be unable to log in until reactivated.`
              : `${changing.name} will be able to sign in again.`}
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

type Scan = {
  id: string;
  userId: string;
  code: string;
  verdict: string;
  reason: string;
  date: string;
  user: { name: string; role: string };
  product?: { name: string };
  batch?: { number: string };
  location?: { latitude: number; longitude: number };
};
export function AdminScans({
  endpoint = "/api/admin/verifications",
}: {
  endpoint?: string;
}) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [verdict, setVerdict] = useState("");
  const list = useAdminList<Scan>(endpoint, {
    search: query,
    verdict,
  });
  const [selected, setSelected] = useState<Scan>();
  return (
    <>
      <PageHeading
        title="Verification activity"
        description="Product checks recorded by the mobile app. Standard scans are free."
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
        >
          <select
            aria-label="Verification result"
            value={verdict}
            onChange={(event) => setVerdict(event.target.value)}
          >
            <option value="">All results</option>
            {["GENUINE", "UNCONFIRMED"].map((value) => (
              <option key={value} value={value}>{verificationLabel(value)}</option>
            ))}
          </select>
        </ListToolbar>
        <div className="ad-table-scroll">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Product or code</th>
                <th>Checked by</th>
                <th>Result</th>
                <th>Date</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>
                      {item.product?.name || "Unconfirmed product"}
                    </strong>
                    <small className="ad-code">{item.code}</small>
                  </td>
                  <td>
                    {item.user.name}
                    <small>
                      {
                        roles.find((role) => role.value === item.user.role)
                          ?.title
                      }
                    </small>
                  </td>
                  <td>
                    <Status value={item.verdict} />
                  </td>
                  <td>{date(item.date)}</td>
                  <td>
                    <button
                      className="ad-text-button"
                      onClick={() => setSelected(item)}
                    >
                      View check ↗
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!list.items.length && (
          <Empty
            title={list.busy ? "Loading checks" : "No verification activity"}
            text="Real product checks will appear here when someone scans a QR code in the mobile app."
            icon="scan-outline"
          />
        )}
        {list.pagination}
      </div>
      {selected && (
        <Modal
          title="Verification details"
          subtitle={selected.product?.name || "Unconfirmed product"}
          onClose={() => setSelected(undefined)}
        >
          <Info
            rows={[
              ["Result", <Status value={selected.verdict} />],
              ["Code", selected.code],
              ["Reason", selected.reason],
              ["Batch", selected.batch?.number],
              ["Checked by", selected.user.name],
              ["Account ID", selected.userId],
              ["Date", new Date(selected.date).toLocaleString()],
              [
                "Location",
                selected.location
                  ? `${selected.location.latitude}, ${selected.location.longitude}`
                  : "Not shared",
              ],
            ]}
          />
          {selected.location && (
            <a
              className="ad-button"
              target="_blank"
              rel="noreferrer"
              href={`https://www.google.com/maps?q=${selected.location.latitude},${selected.location.longitude}`}
            >
              View shared location ↗
            </a>
          )}
        </Modal>
      )}
    </>
  );
}

type Case = Report & { user: { name: string; email: string } };
export function AdminCases({
  endpoint = "/api/admin/reports",
}: {
  endpoint?: string;
}) {
  useEffect(() => {
    // Report evidence is for on-screen review; do not include it in printouts.
    document.documentElement.classList.add("vs-report-view");
    return () => document.documentElement.classList.remove("vs-report-view");
  }, []);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const list = useAdminList<Case>(endpoint, {
    search: query,
    status,
  });
  const [selected, setSelected] = useState<string>();
  const report = list.items.find((item) => item.id === selected);
  return (
    <>
      <PageHeading
        title="Product reports"
        description="Review submitted concerns, supporting evidence and investigation progress."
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
        >
          <select
            aria-label="Report status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">All report statuses</option>
            {["open", "investigating", "resolved"].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </ListToolbar>
        <div className="ad-table-scroll">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Reported product</th>
                <th>Reporter</th>
                <th>Evidence</th>
                <th>Status</th>
                <th>Submitted on</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.product}</strong>
                    <small>
                      {item.registration
                        ? `${item.registration.agency}: ${item.registration.number}`
                        : "No linked registration"}
                    </small>
                  </td>
                  <td>{item.user.name}</td>
                  <td>{item.photo ? "Photo attached" : "Description"}</td>
                  <td>
                    <Status value={item.status} />
                  </td>
                  <td>{new Date(item.date).toLocaleString()}</td>
                  <td>
                    <button
                      className="ad-text-button"
                      onClick={() => setSelected(item.id)}
                    >
                      Open case ↗
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!list.items.length && (
          <Empty
            title={list.busy ? "Loading reports" : "No reports in this view"}
            text="Reports submitted in the mobile app will appear here with their evidence and review status."
            icon="flag-outline"
          />
        )}
        {list.pagination}
      </div>
      {report && (
        <CaseDetails
          key={report.id}
          report={report}
          refresh={list.refresh}
          close={() => setSelected(undefined)}
        />
      )}
    </>
  );
}
function CaseDetails({
  report,
  refresh,
  close,
}: {
  report: Case;
  refresh: () => Promise<void>;
  close: () => void;
}) {
  const { request, user } = useStore();
  const [officers, setOfficers] = useState<{ id: string; name: string }[]>([]);
  const [history, setHistory] = useState<
    {
      id: string;
      status: string;
      note?: string;
      actorId: string;
      createdAt: string;
    }[]
  >([]);
  const [status, setStatus] = useState(report.status);
  const [assignee, setAssignee] = useState(report.assignedToId || "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  async function load() {
    const [team, changes] = await Promise.all([
      user?.role === "admin"
        ? api<{ items: { id: string; name: string }[] }>(
            "/api/reports/assignees",
          )
        : Promise.resolve({ items: [] }),
      api<{ items: typeof history }>(`/api/reports/${report.id}/history`),
    ]);
    setOfficers(team.items);
    setHistory(changes.items);
  }
  useEffect(() => {
    void load().catch((e) => setError((e as Error).message));
  }, [report.id]);
  return (
    <Modal
      title={report.product}
      subtitle={`Report #${report.id.slice(0, 8)}`}
      onClose={() => {
        if (!busy) close();
      }}
    >
      <Info
        rows={[
          ["Reporter", report.user.name],
          ["Email", report.user.email],
          ["Submitted on", new Date(report.date).toLocaleString()],
          ["Certifying body", report.agency || "Not assigned"],
          [
            report.registration
              ? `${report.registration.agency} number`
              : "NAFDAC number",
            report.registration?.number || "No linked registered product",
          ],
          ["Registered product", report.registration?.productName],
          ["Manufacturer", report.registration?.manufacturer],
          ["Production batch", report.registration?.batchNumber],
          ["Product code", report.code],
          ["Status", <Status value={report.status} />],
        ]}
      />
      <h3>What was reported</h3>
      <p className="ad-description">{report.description}</p>
      {report.photo && (
        <ReportPhoto
          uri={report.photo}
          product={report.product}
          onRefresh={refresh}
        />
      )}
      {report.location && (
        <a
          className="ad-text-button"
          target="_blank"
          rel="noreferrer"
          href={`https://www.google.com/maps?q=${report.location.latitude},${report.location.longitude}`}
        >
          View shared report location ↗
        </a>
      )}
      {user?.role === "admin" && (
        <form
          className="ad-form ad-section"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError("");
            setSuccess("");
            try {
              await request(`/api/reports/${report.id}/status`, "PATCH", {
                status,
                expectedStatus: report.status,
                assignedToId: assignee || null,
                note,
              });
              setNote("");
              await refresh();
              await load();
              setSuccess(
                "Investigation updated. Internal notes remain private to review teams.",
              );
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <h3>Investigation</h3>
          <div className="ad-form-grid">
            <label>
              Status
              <select
                value={status}
                onChange={(event) =>
                  setStatus(event.target.value as typeof status)
                }
              >
                {["open", "investigating", "resolved"].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label>
              Assigned reviewer
              <select
                value={assignee}
                onChange={(event) => setAssignee(event.target.value)}
              >
                <option value="">Unassigned</option>
                {officers.map((officer) => (
                  <option key={officer.id} value={officer.id}>
                    {officer.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Internal case note
            <textarea
              value={note}
              maxLength={3000}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Record your review findings…"
            />
            <small>
              Only the assigned certifying body and Admin can read internal
              notes. Reporters receive status updates.
            </small>
          </label>
          <Notice error={error} success={success} />
          <button className="ad-button ad-primary" disabled={busy}>
            {busy ? "Saving…" : "Save investigation"}
          </button>
        </form>
      )}
      <div className="ad-section">
        <h3>Case history</h3>
        <div className="ad-timeline">
          <article>
            <span className="ad-timeline-dot" />
            <strong>Report submitted</strong>
            <small>{new Date(report.date).toLocaleString()}</small>
          </article>
          {history.map((item) => (
            <article key={item.id}>
              <span className="ad-timeline-dot" />
              <strong>{item.status}</strong>
              <small>
                {new Date(item.createdAt).toLocaleString()} · Reviewer{" "}
                {item.actorId}
              </small>
              {item.note && <p>{item.note}</p>}
            </article>
          ))}
        </div>
      </div>
    </Modal>
  );
}
