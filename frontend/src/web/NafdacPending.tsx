import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useStore } from "../store";
import { MonitorTools } from "../Management";
import { Button, C, Icon, S } from "../theme";

export function NafdacPending() {
  const { state, user, refresh } = useStore();
  const [queue, setQueue] = useState<"Applications" | "QR approvals">(
    "Applications",
  );
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const applications = state.manufacturers.filter(
    (item) => item.agency === user?.organization && item.status === "pending",
  ).length;
  const batches = state.batches.filter(
    (item) =>
      item.agency === user?.organization &&
      item.approvalStatus === "pending" &&
      (item.qrCount ?? 0) > 0,
  ).length;
  if (user?.role !== "monitor") return null;
  return (
    <View style={{ gap: 24 }}>
      <View style={{ gap: 10 }}>
        <Text style={S.eyebrow}>{user.organization} · PENDING REVIEWS</Text>
        <Text style={S.h1}>Ready for your decision.</Text>
        <Text style={S.text}>
          Review company applications and QR batches awaiting certifying-body
          approval. Approved and rejected submissions leave this queue.
        </Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
        {(
          [
            {
              tab: "Applications",
              label: "Company applications",
              count: applications,
              icon: "business-outline",
            },
            {
              tab: "QR approvals",
              label: "QR batches",
              count: batches,
              icon: "qr-code-outline",
            },
          ] as const
        ).map((item) => (
          <Pressable
            key={item.tab}
            accessibilityRole="tab"
            accessibilityLabel={`${item.label}, ${item.count} pending`}
            accessibilityState={{ selected: queue === item.tab }}
            onPress={() => setQueue(item.tab)}
            style={[
              S.card,
              {
                flex: 1,
                minWidth: 220,
                backgroundColor: queue === item.tab ? C.mint : "#FDFBF7",
                borderColor: queue === item.tab ? C.green : C.line,
              },
            ]}
          >
            <View style={S.between}>
              <Icon
                name={item.icon}
                color={queue === item.tab ? C.green : C.muted}
              />
              <Text style={S.h1}>{item.count}</Text>
            </View>
            <Text style={S.h3}>{item.label}</Text>
            <Text style={S.small}>Awaiting certifying-body review</Text>
          </Pressable>
        ))}
      </View>
      <View style={[S.between, { flexWrap: "wrap" }]}>
        <Text style={[S.small, { flex: 1, minWidth: 200 }]}>
          Counts reflect the currently loaded records. Refresh to retrieve new
          submissions.
        </Text>
        <Button
          secondary
          title="Refresh pending reviews"
          icon="refresh-outline"
          busy={refreshing}
          onPress={async () => {
            setRefreshing(true);
            setError("");
            try {
              await refresh();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setRefreshing(false);
            }
          }}
        />
      </View>
      {!!error && (
        <Text accessibilityRole="alert" style={[S.text, { color: C.red }]}>
          {error}
        </Text>
      )}
      <View style={[S.card, { backgroundColor: "#F3EEE5" }]}>
        <Text style={S.h3}>
          {queue === "Applications"
            ? "Review the company first"
            : "Approve the entire QR batch"}
        </Text>
        <Text style={S.text}>
          {queue === "Applications"
            ? "Check the company name, CAC/RC number and product category. Approval unlocks product registration; QR batches still require a separate certifying-body decision."
            : "Inspect the product, batch dates and QR images before deciding. Pending batches cannot verify as genuine. Rejections require a reason and notify the manufacturer."}
        </Text>
      </View>
      <MonitorTools key={queue} initialTab={queue} embedded pendingOnly />
    </View>
  );
}
