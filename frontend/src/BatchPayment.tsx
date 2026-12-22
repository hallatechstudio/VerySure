import React, { useState } from "react";
import { Text, View } from "react-native";
import type { Batch } from "./domain";
import { money } from "./domain";
import { useStore } from "./store";
import { Badge, Button, C, Field, S } from "./theme";
export function BatchPayment({
  batch,
  onWallet,
  onUpdated,
}: {
  batch: Batch;
  onWallet?: () => void;
  onUpdated?: () => Promise<void>;
}) {
  const { user, state, request } = useStore();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({
    number: batch.number,
    manufactured: batch.manufactured,
    expires: batch.expires,
  });
  const [saved, setSaved] = useState("");
  if (user?.role !== "manufacturer") return null;
  const balance = state.wallets[user.id]?.balanceKobo || 0;
  const fee = batch.paidAt ? 0 : batch.activationFeeKobo;
  const isDraft = batch.submissionStatus === "draft";
  if (batch.paidAt && batch.approvalStatus === "approved")
    return (
      <View style={S.card}>
        <Badge text="Active" />
        <Text style={S.small}>
          Payment and Admin review are complete. These QR codes can now be
          verified.
        </Text>
      </View>
    );
  if (
    submitted ||
    (!isDraft && batch.submissionStatus === "submitted" && batch.paidAt)
  )
    return (
      <View style={S.card}>
        <Badge text="Awaiting Admin review" />
        <Text style={S.text}>
          Payment is confirmed. Your QR codes remain unavailable until Admin
          approves this batch.
        </Text>
      </View>
    );
  return (
    <View style={[S.card, { backgroundColor: "#F5F0E7", gap: 14 }]}>
      <Text style={S.h3}>Review payment</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
        <View
          style={{
            flex: 1,
            minWidth: 160,
            padding: 16,
            backgroundColor: C.cream,
            borderRadius: 12,
            gap: 6,
          }}
        >
          <Text style={S.small}>Batch fee</Text>
          <Text style={S.h3}>{money(fee)}</Text>
        </View>
        <View
          style={{
            flex: 1,
            minWidth: 160,
            padding: 16,
            backgroundColor: C.cream,
            borderRadius: 12,
            gap: 6,
          }}
        >
          <Text style={S.small}>Wallet balance</Text>
          <Text style={S.h3}>{money(balance)}</Text>
        </View>
      </View>
      <Text style={S.small}>
        {batch.paidAt
          ? "This batch fee has already been paid. Resubmitting will not charge your wallet again."
          : "Payment is taken from your wallet after confirmation. Your batch then goes to Admin for review."}
      </Text>
      {batch.reviewReason && <Text style={S.small}>{batch.reviewReason}</Text>}
      {isDraft && !editing && (
        <Button
          title="Edit draft details"
          secondary
          disabled={busy}
          onPress={() => {
            setConfirm(false);
            setSaved("");
            setEditing(true);
          }}
        />
      )}
      {isDraft && editing && (
        <View style={{ gap: 12 }}>
          <Field
            label="Batch number"
            value={draft.number}
            onChangeText={(number) =>
              setDraft((value) => ({ ...value, number }))
            }
          />
          <Field
            label="Manufacture date (YYYY-MM-DD)"
            value={draft.manufactured}
            onChangeText={(manufactured) =>
              setDraft((value) => ({ ...value, manufactured }))
            }
          />
          <Field
            label="Expiry date (YYYY-MM-DD)"
            value={draft.expires}
            onChangeText={(expires) =>
              setDraft((value) => ({ ...value, expires }))
            }
          />
          <Button
            title="Save draft details"
            busy={busy}
            onPress={async () => {
              setBusy(true);
              setError("");
              try {
                await request(
                  `/api/manufacturer/batches/${batch.id}/draft`,
                  "PATCH",
                  draft,
                );
                await onUpdated?.();
                setEditing(false);
                setSaved(
                  "Draft updated. Your existing payment and QR codes have been kept.",
                );
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          />
          <Button
            title="Cancel changes"
            secondary
            disabled={busy}
            onPress={() => setEditing(false)}
          />
        </View>
      )}
      {!!saved && <Text style={S.small}>{saved}</Text>}
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: C.red }}>
          {error}
        </Text>
      )}
      {!editing && onWallet && balance >= fee && (
        <Button title="Top Up" secondary onPress={onWallet} disabled={busy} />
      )}
      {!editing &&
        (batch.status === "recalled" ? (
          <Text style={S.text}>Recalled batches cannot be submitted.</Text>
        ) : balance < fee ? (
          <>
            <Text style={S.text}>
              Add {money(fee - balance)} to submit this batch.
            </Text>
            <Button title="Make Payment" disabled onPress={() => {}} />
            {onWallet && (
              <Button title="Top Up" icon="wallet-outline" onPress={onWallet} />
            )}
          </>
        ) : confirm ? (
          <>
            <Text style={S.text}>
              Confirm{" "}
              {fee > 0
                ? `a wallet payment of ${money(fee)} and submit`
                : "submission of"}{" "}
              this batch to Admin?
            </Text>
            <Button
              title={fee > 0 ? "Confirm payment" : "Confirm submission"}
              busy={busy}
              onPress={async () => {
                setBusy(true);
                setError("");
                try {
                  await request(
                    `/api/manufacturer/batches/${batch.id}/submit`,
                    "POST",
                    {},
                  );
                  setSubmitted(true);
                  await onUpdated?.();
                  setConfirm(false);
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            />
            <Button
              title="Keep as draft"
              secondary
              disabled={busy}
              onPress={() => setConfirm(false)}
            />
          </>
        ) : (
          <Button
            title={fee > 0 ? "Make Payment" : "Submit to Admin"}
            onPress={() => setConfirm(true)}
          />
        ))}
    </View>
  );
}
