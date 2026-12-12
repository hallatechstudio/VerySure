import React, { useState } from "react";
import { Text, View } from "react-native";
import { useStore } from "./store";
import { api } from "./api";
import type { Batch, Code, Product } from "./domain";
import { Badge, Button, C, Field, S } from "./theme";
import { QrImage } from "./QrFiles";
import { ProductDetails } from "./ProductDetails";
export function BatchReview({
  batch,
  productOverride,
  companyName,
  onReviewed,
}: {
  batch: Batch;
  productOverride?: Product;
  companyName?: string;
  onReviewed?: () => Promise<void>;
}) {
  const { state, request } = useStore();
  const [reason, setReason] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<Code[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [decision, setDecision] = useState<"approved" | "rejected">();
  async function load(next?: string) {
    setBusy(true);
    setFeedback("");
    try {
      const result = await api<{ items: Code[]; nextCursor: string | null }>(
        `/api/monitor/batches/${batch.id}/codes${next ? `?cursor=${encodeURIComponent(next)}` : ""}`,
      );
      setCodes(result.items);
      setCursor(result.nextCursor);
    } catch (e) {
      setFeedback((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function review(status: "approved" | "rejected") {
    if (status === "rejected" && !reason.trim()) {
      setFeedback("Give the manufacturer a rejection reason.");
      return;
    }
    setBusy(true);
    setFeedback("");
    try {
      await request(`/api/monitor/batches/${batch.id}/review`, "POST", {
        status,
        ...(status === "rejected" ? { reason: reason.trim() } : {}),
      });
      setFeedback(`Batch ${status}. The manufacturer has been notified.`);
      setDecision(undefined);
      await onReviewed?.();
    } catch (e) {
      setFeedback((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const product =
    productOverride ||
    state.products.find((item) => item.id === batch.productId);
  return (
    <View style={S.card}>
      <Text style={S.small}>
        certifying body approval is independent of payment. Manufacturers
        activate new approved batches with a separate wallet payment; certifying
        body officers are not charged.
      </Text>
      <View style={S.between}>
        <Text style={[S.h3, { flex: 1 }]}>{batch.number}</Text>
        <Badge text={batch.approvalStatus} />
      </View>
      <Text style={S.h2}>{product?.name || "Product"}</Text>
      {product && <ProductDetails product={product} />}
      {product && (
        <Text selectable style={S.small}>
          Product regulatory number: {product.regulatory}
        </Text>
      )}
      <Text style={S.text}>
        {companyName ||
          state.manufacturers.find(
            (item) => item.id === product?.manufacturerId,
          )?.name}{" "}
        · {batch.agency}
      </Text>
      <Text style={S.small}>
        {batch.quantity.toLocaleString()} QR codes · {batch.manufactured} →{" "}
        {batch.expires}
      </Text>
      {!!batch.reviewReason && <Text style={S.text}>{batch.reviewReason}</Text>}
      <Button
        secondary
        title="Inspect QR codes"
        busy={busy}
        onPress={() => load()}
      />
      {!!codes.length && (
        <View style={{ gap: 12 }}>
          <Text style={S.small}>
            This page contains {codes.length} codes. The decision applies to all{" "}
            {batch.quantity} codes in the batch.
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
            {codes.map((code) => (
              <View
                key={code.value}
                style={[S.card, { width: 230, flexGrow: 1 }]}
              >
                <QrImage value={code.value} photo={code.photo} />
                <Text selectable style={S.small}>
                  {code.value}
                </Text>
              </View>
            ))}
          </View>
          {cursor && (
            <Button
              secondary
              title="Next page of codes"
              onPress={() => load(cursor)}
              busy={busy}
            />
          )}
        </View>
      )}
      {batch.approvalStatus === "pending" && (
        <>
          <Text style={S.small}>
            Confirm the product details and QR values before approving the
            entire batch.
          </Text>
          <Field
            label="Reason if rejecting"
            value={reason}
            onChangeText={(value) => {
              setReason(value);
              setDecision(undefined);
            }}
            multiline
          />
          {decision ? (
            <View style={{ gap: 12 }}>
              <Text style={S.text}>
                Confirm {decision === "approved" ? "approval" : "rejection"} of
                all {batch.quantity} QR codes in batch {batch.number}. The
                manufacturer will be notified.
              </Text>
              <Button
                title="Confirm batch decision"
                busy={busy}
                onPress={() => review(decision)}
              />
              <Button
                secondary
                title="Cancel decision"
                disabled={busy}
                onPress={() => setDecision(undefined)}
              />
            </View>
          ) : (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
              <Button
                title="Approve QR batch"
                busy={busy}
                onPress={() => setDecision("approved")}
              />
              <Button
                secondary
                title="Reject QR batch"
                busy={busy}
                onPress={() => {
                  if (!reason.trim())
                    setFeedback("Give the manufacturer a rejection reason.");
                  else {
                    setFeedback("");
                    setDecision("rejected");
                  }
                }}
              />
            </View>
          )}
        </>
      )}
      {!!feedback && (
        <Text accessibilityRole="alert" style={[S.text, { color: C.red }]}>
          {feedback}
        </Text>
      )}
    </View>
  );
}
