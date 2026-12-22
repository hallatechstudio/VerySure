import React, { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { useStore } from "../store";
export type EditorDraft = {
  id: string;
  data: {
    product?: any;
    codeLevel?: "batch" | "carton" | "unit";
    codeType?: "qr" | "barcode";
    codeFormat?: string;
    source: string;
    form: {
      number: string;
      quantity: string;
      manufactured: string;
      expires: string;
      cartonCount?: string;
      unitsPerCarton?: string;
    };
    imported: import("../QrFiles").ImportedQr[];
    existingCodes: string[];
    search?: string;
    rawCodes?: string;
  };
  updatedAt?: string;
  dirty?: boolean;
};
const prefix = (userId: string) => `verysure:batch-draft:${userId}:`;
export function useBatchDraft(id: string, data: EditorDraft["data"]) {
  const { user } = useStore();
  const [status, setStatus] = useState("Your changes are saved automatically.");
  const latest = useRef(data);
  latest.current = data;
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const finished = useRef(false);
  const key = prefix(user!.id) + id;
  const serialized = JSON.stringify(data);
  const hasContent = !!(
    data.search ||
    data.product ||
    data.form.number ||
    data.form.manufactured ||
    data.form.expires ||
    data.imported.length ||
    data.existingCodes.length ||
    data.rawCodes ||
    data.source !== "upload" ||
    data.form.quantity !== "1" ||
    (data.codeLevel && data.codeLevel !== "batch") ||
    (data.codeType && data.codeType !== "qr") ||
    (data.form.cartonCount && data.form.cartonCount !== "1") ||
    (data.form.unitsPerCarton && data.form.unitsPerCarton !== "1")
  );
  function cache(value: EditorDraft["data"]) {
    try {
      localStorage.setItem(
        key,
        JSON.stringify({
          id,
          data: value,
          dirty: true,
          updatedAt: new Date().toISOString(),
        }),
      );
      return true;
    } catch {
      return false;
    }
  }
  function save(value = latest.current) {
    if (finished.current) return queue.current;
    const cached = cache(value);
    setStatus("Saving draft…");
    const job = queue.current
      .catch(() => {})
      .then(() => api(`/api/manufacturer/batch-drafts/${id}`, "PATCH", value));
    queue.current = job;
    job.then(
      (result) => {
        try {
          const current = JSON.parse(localStorage.getItem(key) || "null");
          if (current && JSON.stringify(current.data) === JSON.stringify(value))
            localStorage.setItem(
              key,
              JSON.stringify({
                ...current,
                dirty: false,
                updatedAt: (result as EditorDraft).updatedAt,
              }),
            );
        } catch {}
        if (JSON.stringify(latest.current) === JSON.stringify(value))
          setStatus("Draft saved");
      },
      () =>
        setStatus(
          cached
            ? "Saved on this device. Server save failed; retry before continuing."
            : "Draft could not be saved. Keep this page open and retry.",
        ),
    );
    return job;
  }
  useEffect(() => {
    if (!hasContent || finished.current) return;
    cache(data);
    setStatus("Saving draft…");
    const timer = setTimeout(() => {
      void save(data).catch(() => {});
    }, 650);
    return () => clearTimeout(timer);
  }, [serialized]);
  useEffect(
    () => () => {
      if (
        !finished.current &&
        (latest.current.search ||
          latest.current.product ||
          latest.current.form.number ||
          latest.current.form.manufactured ||
          latest.current.form.expires ||
          latest.current.rawCodes ||
          latest.current.imported.length ||
          latest.current.source !== "upload" ||
          latest.current.form.quantity !== "1")
      )
        void save().catch(() => {});
    },
    [],
  );
  function finish() {
    finished.current = true;
    try {
      localStorage.removeItem(key);
    } catch {}
  }
  return { save, status, finish, hasContent };
}
export function BatchDraftList({
  onResume,
  revision,
}: {
  onResume: (draft: EditorDraft) => void;
  revision: number;
}) {
  const { user } = useStore();
  const [items, setItems] = useState<EditorDraft[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  async function load() {
    const cached = new Map<string, EditorDraft>();
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)!;
        if (key.startsWith(prefix(user!.id))) {
          const d = JSON.parse(localStorage.getItem(key)!);
          cached.set(d.id, d);
        }
      }
    } catch {}
    try {
      const result = await api<{ items: EditorDraft[]; closedIds: string[] }>(
        "/api/manufacturer/batch-drafts",
      );
      for (const id of result.closedIds) {
        cached.delete(id);
        try {
          localStorage.removeItem(prefix(user!.id) + id);
        } catch {}
      }
      for (const d of result.items) {
        const local = cached.get(d.id);
        if (
          !local ||
          (!local.dirty && (d.updatedAt || "") > (local.updatedAt || ""))
        )
          cached.set(d.id, d);
      }
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
    setItems(
      [...cached.values()].sort((a, b) =>
        (b.updatedAt || "").localeCompare(a.updatedAt || ""),
      ),
    );
  }
  useEffect(() => {
    void load();
  }, [revision, user!.id]);
  if (!items.length && !error) return null;
  return (
    <section className="ad-panel" style={{ padding: 24, marginBottom: 24 }}>
      <h2 style={{ marginTop: 0 }}>Your drafts</h2>
      <p className="ad-muted">
        Continue where you left off, or delete an unfinished draft.
      </p>
      {error && <p role="alert">{error}</p>}
      {items.map((d) => (
        <div
          key={d.id}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            padding: "16px 0",
            borderTop: "1px solid #e7dfd3",
            flexWrap: "wrap",
          }}
        >
          <div>
            <strong>{d.data.form.number || "Untitled batch"}</strong>
            <div className="ad-muted">
              {d.data.product?.name || "Product not selected"} · Draft
            </div>
          </div>
          <div className="ad-actions">
            <button
              className="ad-button"
              disabled={!!busy}
              onClick={() => onResume(d)}
            >
              Continue editing
            </button>
            <button
              className="ad-text-button"
              disabled={!!busy}
              onClick={async () => {
                if (!window.confirm("Delete this unfinished draft?")) return;
                setBusy(d.id);
                setError("");
                try {
                  // Save a locally cached draft first, so deletion leaves a tombstone against late saves.
                  await api(
                    `/api/manufacturer/batch-drafts/${d.id}`,
                    "PATCH",
                    d.data,
                  );
                  await api(`/api/manufacturer/batch-drafts/${d.id}`, "DELETE");
                  localStorage.removeItem(prefix(user!.id) + d.id);
                  setItems((x) => x.filter((v) => v.id !== d.id));
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy("");
                }
              }}
            >
              Delete draft
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}
