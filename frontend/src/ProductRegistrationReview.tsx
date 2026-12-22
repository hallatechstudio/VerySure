import React, { useState } from "react";
import { Text, View } from "react-native";
import { useStore } from "./store";
import type { Product } from "./domain";
import { Button, Field, S } from "./theme";
export function ProductRegistrationReview({
  product,
  onReviewed,
}: {
  product: Product;
  onReviewed: () => Promise<void>;
}) {
  const { request, user } = useStore();
  const [reason, setReason] = useState("");
  const [decision, setDecision] = useState<"approved" | "rejected">();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (user?.role !== "admin" || product.registrationStatus !== "pending")
    return null;
  return (
    <View style={{ gap: 12 }}>
      <Text style={S.h3}>Verify product registration once</Text>
      <Text style={S.text}>
        Check {product.regulatory} and the declared product details against the
        official register. This is an internal Verysure review, not a new
        regulatory certificate.
      </Text>
      <Text
        style={S.small}
        onPress={() => {
          void import("react-native").then(({ Linking }) =>
            Linking.openURL("https://registration.nafdac.gov.ng/"),
          );
        }}
      >
        Open official NAFDAC lookup ↗
      </Text>
      <Field
        label="Reason if rejecting"
        value={reason}
        onChangeText={setReason}
        multiline
      />
      {!!error && (
        <Text accessibilityRole="alert" style={S.text}>
          {error}
        </Text>
      )}
      {decision ? (
        <>
          <Text style={S.text}>
            Confirm{" "}
            {decision === "approved"
              ? "verification of this product registration"
              : "rejection"}
            ? The manufacturer will be notified.
          </Text>
          <Button
            title="Confirm registration decision"
            busy={busy}
            onPress={async () => {
              setError("");
              if (decision === "rejected" && !reason.trim()) {
                setError("Enter a rejection reason.");
                return;
              }
              setBusy(true);
              try {
                await request(
                  `/api/admin/products/${product.id}/review`,
                  "POST",
                  {
                    status: decision,
                    ...(reason.trim() ? { reason: reason.trim() } : {}),
                  },
                );
                await onReviewed();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          />
          <Button
            title="Cancel decision"
            secondary
            disabled={busy}
            onPress={() => setDecision(undefined)}
          />
        </>
      ) : (
        <>
          <Button
            title="Verify registration"
            onPress={() => setDecision("approved")}
          />
          <Button
            title="Reject registration"
            secondary
            onPress={() => setDecision("rejected")}
          />
        </>
      )}
    </View>
  );
}
