import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { api } from "../api";
import { useStore } from "../store";
import { Badge, Button, C, Empty, S } from "../theme";

type Analytics = {
  days: number;
  scope: string;
  scans: number;
  products: number;
  locations: number;
  enquiries: number;
  verdicts: { verdict: string; _count: number }[];
  batches: { approvalStatus: string; _count: number }[];
  reports: { status: string; _count: number }[];
  daily: { day: string; count: number }[];
};
function downloadCsv(name: string, rows: (string | number)[][]) {
  const csv = rows
    .map((row) =>
      row
        .map((value) => {
          const raw = String(value);
          const safe = /^[=+@\-\t\r]/.test(raw) ? `'${raw}` : raw;
          return `"${safe.replace(/"/g, '""')}"`;
        })
        .join(","),
    )
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function AnalyticsPanel() {
  const { user } = useStore();
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Analytics>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function load() {
    setBusy(true);
    setError("");
    try {
      setData(await api<Analytics>(`/api/analytics?days=${days}`));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void load();
  }, [days]);
  return (
    <View style={{ gap: 20 }}>
      <Text style={S.h1}>Analytics & reports.</Text>
      <Text style={S.text}>
        Database totals for{" "}
        {user?.role === "manufacturer" ? "your products" : "the platform"}. Scan
        and report activity uses the selected period; product and batch totals
        include all records.
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {[7, 30, 90].map((value) => (
          <Button
            secondary={days !== value}
            key={value}
            title={`${value} days`}
            disabled={busy}
            onPress={() => setDays(value)}
          />
        ))}
        <Button
          secondary
          title="Refresh analytics"
          busy={busy}
          onPress={load}
        />
      </View>
      {!!error && (
        <Text accessibilityRole="alert" style={[S.text, { color: C.red }]}>
          {error}
        </Text>
      )}
      {data && (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
            {[
              ["Scans", data.scans],
              ["Products", data.products],
              ["Scans with shared location", data.locations],
              ...(user?.role === "manufacturer"
                ? [["Customer enquiries", data.enquiries]]
                : []),
            ].map(([label, value]) => (
              <View
                key={String(label)}
                style={[S.card, { minWidth: 170, flex: 1 }]}
              >
                <Text style={S.h1}>{value.toLocaleString()}</Text>
                <Text style={S.small}>{label}</Text>
              </View>
            ))}
          </View>
          <View style={S.card}>
            <Text style={S.h2}>Scan activity · UTC dates</Text>
            {!data.daily.length && (
              <Empty
                icon="bar-chart-outline"
                title="No scans in this period"
                body="Activity will appear after products are scanned."
              />
            )}
            {data.daily.map((row) => (
              <View key={row.day} style={{ gap: 5 }}>
                <View style={S.between}>
                  <Text style={S.small}>{row.day}</Text>
                  <Text style={S.small}>{row.count}</Text>
                </View>
                <View
                  style={{
                    height: 12,
                    borderRadius: 6,
                    backgroundColor: C.sand,
                  }}
                >
                  <View
                    style={{
                      height: 12,
                      borderRadius: 6,
                      backgroundColor: C.green,
                      width: `${Math.max(1, (row.count / Math.max(...data.daily.map((day) => day.count))) * 100)}%`,
                    }}
                  />
                </View>
              </View>
            ))}
          </View>
          <View style={S.card}>
            <Text style={S.h2}>Verification results</Text>
            {data.verdicts.map((item) => (
              <View key={item.verdict} style={S.between}>
                <Badge text={item.verdict} />
                <Text style={S.h3}>{item._count}</Text>
              </View>
            ))}
            <Text style={S.h2}>Batch eligibility · all time</Text>
            {data.batches.map((item) => (
              <Text key={item.approvalStatus} style={S.text}>
                {item.approvalStatus}: {item._count}
              </Text>
            ))}
            {user?.role !== "manufacturer" && (
              <>
                <Text style={S.h2}>Product reports</Text>
                {data.reports.map((item) => (
                  <Text key={item.status} style={S.text}>
                    {item.status}: {item._count}
                  </Text>
                ))}
              </>
            )}
          </View>
          <Button
            secondary
            title="Download analytics CSV"
            disabled={busy || !!error}
            onPress={() =>
              downloadCsv("verysure-analytics.csv", [
                ["Scope", data.scope],
                ["Period (days)", data.days],
                ["Scans", data.scans],
                ["Products (all time)", data.products],
                ["Scans with location", data.locations],
                ...data.verdicts.map((item) => [item.verdict, item._count]),
                ...data.batches.map((item) => [
                  `Batch ${item.approvalStatus} (all time)`,
                  item._count,
                ]),
                ...data.reports.map((item) => [
                  `Report ${item.status}`,
                  item._count,
                ]),
                ["UTC date", "Scans"],
                ...data.daily.map((item) => [item.day, item.count]),
              ])
            }
          />
        </>
      )}
    </View>
  );
}
