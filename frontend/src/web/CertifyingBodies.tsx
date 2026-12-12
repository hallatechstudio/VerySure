import React, { useEffect, useState } from "react";
import { api } from "../api";
import { useStore } from "../store";
import { AdminOfficers } from "./AdminRecords";
import { Empty, Modal, Notice, PageHeading, Status } from "./AdminUI";
type Body = {
  code: string;
  name: string;
  active: boolean;
  officerCount: number;
  manufacturerCount: number;
};
export function CertifyingBodies() {
  const { request } = useStore();
  const [items, setItems] = useState<Body[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Body>();
  const [editing, setEditing] = useState<Body | "new">();
  const [form, setForm] = useState({ code: "", name: "", active: true });
  async function load() {
    setBusy(true);
    setError("");
    try {
      setItems(
        (await api<{ items: Body[] }>("/api/admin/certifying-bodies")).items,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  if (selected)
    return (
      <>
        <button
          className="ad-text-button"
          onClick={() => {
            setSelected(undefined);
            void load();
          }}
        >
          ← Certifying bodies
        </button>
        <AdminOfficers body={selected.code} />
      </>
    );
  return (
    <>
      <PageHeading
        title="Certifying bodies"
        description="Manage regulatory organisations and the officers who review their manufacturers and QR batches."
        action={
          <button
            className="ad-button ad-primary"
            onClick={() => {
              setForm({ code: "", name: "", active: true });
              setEditing("new");
              setError("");
            }}
          >
            ＋ Add certifying body
          </button>
        }
      />
      <Notice error={error} />
      <div className="ad-panel">
        <div className="ad-panel-heading">
          <h2>Registered bodies</h2>
          <button className="ad-button" disabled={busy} onClick={load}>
            Refresh
          </button>
        </div>
        <div className="ad-table-scroll">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Certifying body</th>
                <th>Status</th>
                <th>Officers</th>
                <th>Manufacturers</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((body) => (
                <tr key={body.code}>
                  <td>
                    <strong>{body.code}</strong>
                    <small>{body.name}</small>
                  </td>
                  <td>
                    <Status value={body.active ? "active" : "inactive"} />
                  </td>
                  <td>{body.officerCount}</td>
                  <td>{body.manufacturerCount}</td>
                  <td>
                    <div className="ad-actions">
                      <button
                        className="ad-text-button"
                        onClick={() => setSelected(body)}
                      >
                        Manage officers ↗
                      </button>
                      <button
                        className="ad-text-button"
                        onClick={() => {
                          setForm({
                            code: body.code,
                            name: body.name,
                            active: body.active,
                          });
                          setEditing(body);
                          setError("");
                        }}
                      >
                        Edit
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!items.length && (
          <Empty
            title={busy ? "Loading certifying bodies" : "No certifying bodies"}
            text="Add a body, then create its officer accounts."
          />
        )}
      </div>
      {editing && (
        <Modal
          title={
            editing === "new" ? "Add certifying body" : `Edit ${editing.code}`
          }
          onClose={() => {
            if (!busy) setEditing(undefined);
          }}
        >
          <form
            className="ad-form"
            onSubmit={async (event) => {
              event.preventDefault();
              setBusy(true);
              setError("");
              try {
                await request(
                  editing === "new"
                    ? "/api/admin/certifying-bodies"
                    : `/api/admin/certifying-bodies/${editing.code}`,
                  editing === "new" ? "POST" : "PATCH",
                  editing === "new"
                    ? { code: form.code, name: form.name }
                    : { name: form.name, active: form.active },
                );
                setEditing(undefined);
                await load();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Short code
              <input
                required
                pattern="[A-Z][A-Z0-9-]{1,29}"
                maxLength={30}
                readOnly={editing !== "new"}
                placeholder="For example, SON"
                value={form.code}
                onChange={(event) =>
                  setForm({ ...form, code: event.target.value.toUpperCase() })
                }
              />
            </label>
            <label>
              Full organisation name
              <input
                required
                minLength={2}
                maxLength={200}
                value={form.name}
                onChange={(event) =>
                  setForm({ ...form, name: event.target.value })
                }
              />
            </label>
            {editing !== "new" && (
              <label>
                Status
                <select
                  value={form.active ? "active" : "inactive"}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      active: event.target.value === "active",
                    })
                  }
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </label>
            )}
            <p className="ad-help">
              Only active bodies can receive new manufacturer registrations or
              sign in. Deactivating a body ends its officers’ sessions and
              pauses new product and batch creation for its manufacturers.
              Existing records are retained.
            </p>
            <Notice error={error} />
            <div className="ad-form-footer">
              <button
                type="button"
                className="ad-button"
                disabled={busy}
                onClick={() => setEditing(undefined)}
              >
                Cancel
              </button>
              <button className="ad-button ad-primary" disabled={busy}>
                {busy ? "Saving…" : "Save certifying body"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
