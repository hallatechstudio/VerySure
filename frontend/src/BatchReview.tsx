import React, { useState } from "react";
import { Text, View } from "react-native";
import { useStore } from "./store";
import { api } from "./api";
import type { Batch, Code, Product } from "./domain";
import { Badge, Button, S } from "./theme";
import { QrImage } from "./QrFiles";
import { ProductDetails } from "./ProductDetails";
export function BatchReview({
  batch,
  productOverride,
  companyName,
}: {
  batch: Batch;
  productOverride?: Product;
  companyName?: string;
  onReviewed?: () => Promise<void>;
}) {
  const { state } = useStore();
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<Code[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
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
  const product =
    productOverride ||
    state.products.find((item) => item.id === batch.productId);
  return (
    <View style={S.card}>
      <Text style={S.small}>
        View the registered product and QR details. Admin manages company,
        product and paid batch approval.
      </Text>
      <View style={S.between}>
        <Text style={[S.h3, { flex: 1 }]}>{batch.number}</Text>
        <Badge text={batch.approvalStatus} />
      </View>
      <Text style={S.h2}>{product?.name || "Product"}</Text>
      {product && <ProductDetails product={product} />}
      {product && (
        <Text selectable style={S.small}>
          {batch.agency || "NAFDAC"} number: {product.regulatory}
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
        {batch.quantity.toLocaleString()} codes · {batch.manufactured} →{" "}
        {batch.expires}
      </Text>
      {!!batch.reviewReason && <Text style={S.text}>{batch.reviewReason}</Text>}
      <Button
        secondary
        title="Inspect codes"
        busy={busy}
        onPress={() => load()}
      />
      {!!codes.length && (
        <View style={{ gap: 12 }}>
          <Text style={S.small}>
            This page contains {codes.length} of {batch.quantity} batch codes.
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
            {codes.map((code) => (
              <View
                key={code.value}
                style={[S.card, { width: 230, flexGrow: 1 }]}
              >
                <QrImage value={code.value} photo={code.photo} type={code.type} format={code.format} />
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
      <Text style={S.small}>
        Batch records are read-only for regulatory oversight. Product
        registration is reviewed separately. Admin reviews submitted batches after payment.
      </Text>
      {!!feedback && <Text style={S.text}>{feedback}</Text>}
    </View>
  );
}
