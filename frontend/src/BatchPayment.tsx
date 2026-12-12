import React, { useState } from "react";
import { Text, View } from "react-native";
import type { Batch } from "./domain";
import { money } from "./domain";
import { useStore } from "./store";
import { Badge, Button, C, S } from "./theme";

export function BatchPayment({
  batch,
  onWallet,
}: {
  batch: Batch;
  onWallet?: () => void;
}) {
  const { user, state, request } = useStore();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [paid, setPaid] = useState(false);
  const [error, setError] = useState("");
  if (user?.role !== "manufacturer") return null;
  const fee = batch.activationFeeKobo;
  const balance = state.wallets[user.id]?.balanceKobo ?? 0;
  if (fee === 0)
    return (
      <Text style={S.small}>
        Existing batch · no retroactive activation charge.
      </Text>
    );
  if (batch.paidAt || paid)
    return (
      <View style={S.row}>
        <Badge text="Paid" />
        <Text style={S.small}>{money(fee)} activation fee paid.</Text>
      </View>
    );
  return (
    <View style={[S.card, { backgroundColor: "#F5F0E7", gap: 12 }]}>
      <Text style={S.h3}>Manufacturer activation fee · {money(fee)}</Text>
      {batch.approvalStatus !== "approved" ? (
        <Text style={S.text}>
          Pay only after certifying body approves this batch. Rejected
          applications are not charged.
        </Text>
      ) : batch.status === "recalled" ? (
        <Text style={S.text}>
          This batch is recalled. It cannot be activated.
        </Text>
      ) : (
        <>
          <Badge text="Payment required" />
          <Text style={S.text}>
            certifying body has approved this batch. Activate all its QR codes
            with a single wallet payment. Consumer, retailer and wholesaler
            scans remain free.
          </Text>
          <Text style={S.small}>Wallet balance: {money(balance)}</Text>
          {!!error && (
            <Text accessibilityRole="alert" style={[S.text, { color: C.red }]}>
              {error}
            </Text>
          )}
          {balance < fee ? (
            <>
              <Text style={S.text}>
                Add {money(fee - balance)} to your manufacturer wallet to
                continue.
              </Text>
              {onWallet && (
                <Button
                  secondary
                  title="Add money to wallet"
                  icon="wallet-outline"
                  onPress={onWallet}
                />
              )}
            </>
          ) : confirming ? (
            <>
              <Text style={[S.text, { color: C.ink }]}>
                Confirm a deduction of {money(fee)} from your wallet for batch{" "}
                {batch.number}. This activates this batch once.
              </Text>
              <Button
                title={`Confirm payment · ${money(fee)}`}
                busy={busy}
                onPress={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await request(
                      `/api/manufacturer/batches/${batch.id}/pay`,
                      "POST",
                      {},
                    );
                    setPaid(true);
                    setConfirming(false);
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              />
              <Button
                secondary
                title="Cancel"
                disabled={busy}
                onPress={() => setConfirming(false)}
              />
            </>
          ) : (
            <Button
              title={`Pay ${money(fee)} & activate batch`}
              icon="checkmark-circle-outline"
              onPress={() => setConfirming(true)}
            />
          )}
        </>
      )}
    </View>
  );
}
