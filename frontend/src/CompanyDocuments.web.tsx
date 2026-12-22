import React, { useState } from "react";
import { api, imageUrl } from "./api";
export type CompanyDocument = { id: string; uri: string; filename?: string };
export function DocumentLinks({ urls }: { urls: string[] }) {
  return (
    <div style={{ display: "grid", gap: 10 }}>
      {urls.map((url, index) => (
        <a
          key={url}
          href={imageUrl(url)}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            display: "flex",
            gap: 12,
            alignItems: "center",
            padding: 16,
            border: "1px solid #e8dfd2",
            borderRadius: 9,
            textDecoration: "none",
            color: "#493c2e",
            fontSize: 12,
          }}
        >
          <span aria-hidden="true">↗</span>Open supporting document {index + 1}
        </a>
      ))}
    </div>
  );
}
export function CompanyDocuments({
  value,
  onChange,
  onBusy,
}: {
  value: CompanyDocument[];
  onChange: (value: CompanyDocument[]) => void;
  onBusy?: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <label
        style={{
          padding: 20,
          border: "1px dashed #c8bba5",
          borderRadius: 12,
          background: "#faf7f1",
          fontSize: 12,
          lineHeight: 1.8,
        }}
      >
        Upload existing documents
        <input
          style={{ display: "block", marginTop: 10, maxWidth: "100%" }}
          type="file"
          multiple
          accept="application/pdf,image/jpeg,image/png,image/webp"
          aria-label="Upload company documents"
          disabled={busy || value.length >= 6}
          onChange={async (event) => {
            const files = Array.from(event.target.files || []);
            event.target.value = "";
            if (!files.length) return;
            if (
              files.length + value.length > 6 ||
              files.some((file) => file.size > 10 * 1024 * 1024)
            ) {
              setError("Choose up to six PDF or image files, 10 MB each.");
              return;
            }
            setBusy(true);
            onBusy?.(true);
            setError("");
            const saved = [...value];
            try {
              for (const file of files) {
                const data = new FormData();
                data.append("file", file);
                const uploaded = await api<{
                  photoId: string;
                  url: string;
                  filename: string;
                }>("/api/manufacturer/documents", "POST", data);
                saved.push({
                  id: uploaded.photoId,
                  uri: uploaded.url,
                  filename: uploaded.filename,
                });
                onChange([...saved]);
              }
            } catch (failure) {
              setError((failure as Error).message);
            } finally {
              setBusy(false);
              onBusy?.(false);
            }
          }}
        />
        <span style={{ color: "#8b8073" }}>
          PDF, JPEG, PNG or WebP. Up to six files, 10 MB each.
        </span>
      </label>
      {busy && <p role="status">Uploading documents…</p>}
      {error && (
        <p role="alert" style={{ color: "#c42121", fontSize: 12 }}>
          {error}
        </p>
      )}
      {value.map((file, index) => (
        <div
          key={file.id}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: 14,
            border: "1px solid #e8dfd2",
            borderRadius: 9,
          }}
        >
          <a
            style={{
              flex: 1,
              fontSize: 12,
              color: "#493c2e",
              overflowWrap: "anywhere",
            }}
            href={imageUrl(file.uri)}
            target="_blank"
            rel="noopener noreferrer"
          >
            {file.filename || `Supporting document ${index + 1}`}
          </a>
          <button
            type="button"
            className="ad-text-button"
            disabled={busy}
            onClick={() =>
              onChange(value.filter((item) => item.id !== file.id))
            }
          >
            Remove
          </button>
        </div>
      ))}
    </div>
  );
}
