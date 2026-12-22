import React, { useState } from "react";
import type { Batch } from "../domain";
import { money } from "../domain";
import { useStore } from "../store";
export function AdminBatchDecision({
  batch,
  onReviewed,
}: {
  batch: Batch;
  onReviewed: () => Promise<void>;
}) {
  const { request } = useStore();
  const [reason, setReason] = useState("");
  const [returning, setReturning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (batch.approvalStatus !== "pending" || batch.submissionStatus === "draft")
    return null;
  return (
    <section
      className="ad-panel ad-padded"
      style={{ marginBottom: 0, flexShrink: 0 }}
    >
      <h3>Admin batch review</h3>
      <p className="ad-muted">
        {batch.paidAt
          ? `${money(batch.activationFeeKobo)} payment confirmed. Review the product information and QR records before approval.`
          : "Payment is required before this batch can be reviewed."}
      </p>
      {returning && (
        <label
          className="ad-form"
          style={{ display: "grid", gap: 8, marginTop: 16 }}
        >
          Reason for returning this batch
          <textarea
            autoFocus
            value={reason}
            maxLength={2000}
            placeholder="Explain what the manufacturer needs to correct"
            onChange={(e) => setReason(e.target.value)}
            style={{
              minHeight: 80,
              width: "100%",
              padding: 12,
              border: "1px solid #DFD4C0",
              borderRadius: 8,
              fontFamily: "inherit",
              resize: "vertical",
            }}
          />
        </label>
      )}
      {error && (
        <p role="alert" className="ad-notice ad-error">
          {error}
        </p>
      )}
      <div className="ad-actions" style={{ marginTop: 16 }}>
        {(["approved", "rejected"] as const).map((status) => (
          <button
            key={status}
            type="button"
            className={`ad-button ${status === "approved" ? "ad-primary" : ""}`}
            disabled={busy || !batch.paidAt}
            onClick={async () => {
              if (status === "rejected" && !returning) {
                setReturning(true);
                setError("");
                return;
              }
              if (status === "rejected" && !reason.trim()) {
                setError("Enter a reason before returning this batch.");
                return;
              }
              setBusy(true);
              setError("");
              try {
                await request(`/api/admin/batches/${batch.id}/review`, "POST", {
                  status,
                  ...(reason.trim() ? { reason: reason.trim() } : {}),
                });
                await onReviewed();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy
              ? "Saving…"
              : status === "approved"
                ? "Approve batch"
                : returning
                  ? "Confirm return"
                  : "Return for correction"}
          </button>
        ))}
        {returning && (
          <button
            type="button"
            className="ad-text-button"
            disabled={busy}
            onClick={() => {
              setReturning(false);
              setReason("");
              setError("");
            }}
          >
            Cancel return
          </button>
        )}
      </div>
    </section>
  );
}
