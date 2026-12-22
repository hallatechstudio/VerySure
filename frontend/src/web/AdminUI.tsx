import { verificationLabel } from "../domain";
import React, { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { C, Icon } from "../theme";

export function useAdminList<T>(
  endpoint: string,
  filters: Record<string, string> = {},
) {
  const [items, setItems] = useState<T[]>([]);
  const [total, setTotal] = useState<number>();
  const [next, setNext] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string>();
  const [history, setHistory] = useState<(string | undefined)[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const version = useRef(0);
  const query = JSON.stringify(filters);
  async function load(
    target?: string,
    direction: "reset" | "next" | "previous" = "reset",
  ) {
    const generation = ++version.current;
    setBusy(true);
    setError("");
    try {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(
        JSON.parse(query) as Record<string, string>,
      ))
        if (value) params.set(key, value);
      if (target) params.set("cursor", target);
      const data = await api<{
        items: T[];
        total?: number;
        nextCursor: string | null;
      }>(`${endpoint}?${params}`);
      if (generation !== version.current) return;
      setItems(data.items);
      setTotal(data.total);
      setNext(data.nextCursor);
      setCursor(target);
      if (direction === "next") setHistory((previous) => [...previous, cursor]);
      else if (direction === "previous")
        setHistory((previous) => previous.slice(0, -1));
      else setHistory([]);
    } catch (e) {
      if (generation === version.current) setError((e as Error).message);
    } finally {
      if (generation === version.current) setBusy(false);
    }
  }
  useEffect(() => {
    void load();
    return () => {
      version.current++;
    };
  }, [endpoint, query]);
  return {
    items,
    total,
    busy,
    error,
    refresh: () => load(),
    pagination: (
      <div className="ad-pagination">
        <span>
          {total === undefined
            ? `${items.length} records on this page`
            : `${total.toLocaleString()} matching records`}
        </span>
        <div>
          <button
            className="ad-button"
            type="button"
            disabled={busy || !history.length}
            onClick={() => load(history[history.length - 1], "previous")}
          >
            ← Previous
          </button>
          <span>Page {history.length + 1}</span>
          <button
            className="ad-button"
            type="button"
            disabled={busy || !next}
            onClick={() => {
              if (next) void load(next, "next");
            }}
          >
            Next →
          </button>
        </div>
      </div>
    ),
  };
}
export function PageHeading({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="ad-page-heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </header>
  );
}
export function Status({ value }: { value: string }) {
  const status = value === "Genuine product" ? "GENUINE" : value === "Unconfirmed product" ? "UNCONFIRMED" : value;
  return (
    <span className={`ad-status ad-status-${["FAKE", "UNKNOWN", "UNCONFIRMED"].includes(status) ? "pending" : status.toLowerCase()}`}>
      <span />
      {verificationLabel(value).replaceAll("_", " ").toLowerCase()}
    </span>
  );
}
export function Empty({
  title,
  text,
  icon = "file-tray-outline",
  action,
}: {
  title: string;
  text: string;
  icon?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="ad-empty">
      <span className="ad-empty-icon">
        <Icon name={icon} color={C.muted} size={24} />
      </span>
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  );
}
export function Notice({
  error,
  success,
}: {
  error?: string;
  success?: string;
}) {
  return (
    <>
      {!!error && (
        <div role="alert" className="ad-notice ad-error">
          {error}
        </div>
      )}
      {!!success && (
        <div role="status" className="ad-notice ad-success">
          {success}
        </div>
      )}
    </>
  );
}
export function ListToolbar({
  search,
  onSearch,
  onSubmit,
  children,
  busy,
}: {
  search: string;
  onSearch: (value: string) => void;
  onSubmit: () => void;
  children?: React.ReactNode;
  busy: boolean;
}) {
  return (
    <form
      className="ad-toolbar"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <label className="ad-search">
        <Icon name="search-outline" size={16} color={C.muted} />
        <input
          type="search"
          aria-label="Search records"
          placeholder="Search records…"
          maxLength={100}
          value={search}
          onChange={(event) => onSearch(event.target.value)}
        />
      </label>
      {children}
      <button className="ad-button" disabled={busy} type="submit">
        {busy ? "Loading…" : "Search"}
      </button>
    </form>
  );
}
export function Modal({
  title,
  subtitle,
  children,
  onClose,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const root = element.current!;
    (
      (root.querySelector("input,textarea,select") as HTMLElement | null) ||
      root.querySelector("button")
    )?.focus();
    function key(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        close.current();
      }
      if (event.key === "Tab") {
        const controls = Array.from(
          root.querySelectorAll<HTMLElement>(
            'button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href],[tabindex="0"]',
          ),
        ).filter((node) => node.offsetParent !== null);
        if (!controls.length) {
          event.preventDefault();
          return;
        }
        const first = controls[0],
          last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, []);
  return (
    <div
      className="ad-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close.current();
      }}
    >
      <div
        ref={element}
        className="ad-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ad-dialog-title"
      >
        <header>
          <div>
            <h2 id="ad-dialog-title">{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button
            className="ad-icon-button"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <Icon name="close-outline" size={23} />
          </button>
        </header>
        <div className="ad-modal-content">{children}</div>
      </div>
    </div>
  );
}
export function Info({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="ad-info">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            {value === null || value === undefined || value === ""
              ? "Not supplied"
              : value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
export function date(value?: string) {
  return value
    ? new Date(value).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "—";
}
export function actionName(value: string) {
  const labels: Record<string, string> = {
    "monitor.create": "certifying body officer created",
    "user.status": "Account access changed",
    "manufacturer.review": "Company reviewed",
    "manufacturer.status": "Company status changed",
    "manufacturer.resubmit": "Company application submitted",
    "report.status": "Report updated",
    "product.create": "Product registered",
    "product.update": "Product updated",
    "product.delete": "Draft product deleted",
    "profile.update": "Profile updated",
    "advert.create": "Advert created",
    "advert.update": "Advert updated",
    "notification.broadcast": "Notification sent",
    "wallet.credit": "Wallet credited",
    "platform.local-reset": "Local workspace reset",
    "batch.review": "Historical QR batch review",
    "batch.create": "QR batch created",
    "product.registration.review": "Product registration reviewed",
    "batch.activate": "Batch activated",
  };
  return labels[value] || value.replaceAll(".", " ").replaceAll("_", " ");
}
export function exportCsv(filename: string, rows: (string | number)[][]) {
  const body = rows
    .map((row) =>
      row
        .map((value) => {
          const raw = String(value);
          const safe = /^\s*[=+@\-]/.test(raw) ? `'${raw}` : raw;
          return `"${safe.replaceAll('"', '""')}"`;
        })
        .join(","),
    )
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", body], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
