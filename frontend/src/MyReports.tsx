import React, { useEffect, useState } from "react";
import { Image, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { imageUrl } from "./api";
import type { Report } from "./domain";
import { useMobileList } from "./mobileData";
import { MobileListFooter } from "./MobileListFooter";
import { ReportHistory } from "./ReportHistory";
import { ReportPhoto } from "./ReportPhoto";
import { Badge, C, Empty, Field, Icon, S } from "./theme";
const statuses = [
  { value: "", label: "All" },
  { value: "open", label: "Open" },
  { value: "investigating", label: "In review" },
  { value: "resolved", label: "Resolved" },
];
function ReportRow({ report, onOpen }: { report: Report; onOpen: () => void }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  useEffect(() => setPhotoFailed(false), [report.photo]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open report for ${report.product}, ${report.status}`}
      onPress={onOpen}
      style={({ pressed }) => [
        S.card,
        { padding: 14, gap: 9, borderRadius: 16, opacity: pressed ? 0.75 : 1 },
      ]}
    >
      <View style={[S.row, { alignItems: "flex-start", gap: 12 }]}>
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            backgroundColor: C.sand,
            justifyContent: "center",
            alignItems: "center",
            overflow: "hidden",
          }}
        >
          {report.photo && !photoFailed ? (
            <Image
              accessibilityLabel={`Photo of ${report.product}`}
              source={{ uri: imageUrl(report.photo) }}
              style={{ width: 44, height: 44 }}
              onError={() => setPhotoFailed(true)}
            />
          ) : (
            <Icon name="flag-outline" size={21} color={C.muted} />
          )}
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <View style={[S.between, { alignItems: "flex-start", gap: 8 }]}>
            <Text numberOfLines={1} style={[S.h3, { flex: 1 }]}>
              {report.product}
            </Text>
            <Badge
              text={
                report.status === "investigating" ? "In review" : report.status
              }
            />
          </View>
          <Text
            numberOfLines={2}
            style={[S.text, { fontSize: 13, lineHeight: 19 }]}
          >
            {report.description}
          </Text>
        </View>
      </View>
      <View style={S.between}>
        <Text style={S.small}>
          {new Date(report.date).toLocaleDateString("en-GB", {
            day: "numeric",
            month: "short",
            year: "numeric",
          })}
        </Text>
        <View style={[S.row, { gap: 5 }]}>
          {!!report.photo && (
            <Icon name="attach-outline" size={15} color={C.muted} />
          )}
          <Icon name="chevron-forward" size={16} color={C.red} />
        </View>
      </View>
    </Pressable>
  );
}
export function MyReports({ isRetailer }: { isRetailer: boolean }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [selected, setSelected] = useState<Report>();
  const records = useMobileList<Report>("/api/mobile/reports", {
    search,
    status,
  });
  const report =
    records.items.find((item) => item.id === selected?.id) || selected;
  const filtered = !!search.trim() || !!status;
  return (
    <View style={{ gap: 14 }}>
      <View style={S.between}>
        <Text style={S.h2}>
          {isRetailer ? "Your stock reports" : "Your reports"}
        </Text>
        {records.total !== undefined && (
          <View style={[S.pill, { backgroundColor: C.rose }]}>
            <Text style={[S.small, { color: C.red }]}>{records.total}</Text>
          </View>
        )}
      </View>
      <Text style={S.small}>
        Follow your reports and their review status. Tap a report to see the
        full details and case history.
      </Text>
      <Field
        label="Search reports"
        value={search}
        onChangeText={setSearch}
        placeholder="Product, code or report details"
        returnKeyType="search"
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
      >
        {statuses.map((item) => (
          <Pressable
            key={item.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: status === item.value }}
            onPress={() => setStatus(item.value)}
            style={[
              S.pill,
              {
                paddingHorizontal: 16,
                paddingVertical: 11,
                backgroundColor: status === item.value ? C.ink : C.sand,
              },
            ]}
          >
            <Text
              style={[
                S.small,
                { color: status === item.value ? "white" : C.muted },
              ]}
            >
              {item.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      {records.items.length > 0 && (
        <Text style={S.small}>
          {records.total !== undefined
            ? `Showing ${records.items.length} of ${records.total} ${filtered ? "matching " : ""}reports`
            : `${records.items.length} reports loaded`}{" "}
          · Newest first
        </Text>
      )}
      {records.items.map((item) => (
        <ReportRow
          key={item.id}
          report={item}
          onOpen={() => setSelected(item)}
        />
      ))}
      {!records.busy && !records.error && !records.items.length && (
        <Empty
          icon="flag-outline"
          title={filtered ? "No matching reports" : "No reports yet"}
          body={
            filtered
              ? "Try another search or select All to see your other reports."
              : "Your submitted reports and their status will appear here."
          }
        />
      )}
      <MobileListFooter list={records} label="Load more reports" />
      <Modal
        visible={!!report}
        animationType="slide"
        onRequestClose={() => setSelected(undefined)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: C.cream }}>
          <View
            style={[
              S.between,
              {
                paddingHorizontal: 24,
                paddingVertical: 16,
                borderBottomWidth: 1,
                borderBottomColor: C.line,
              },
            ]}
          >
            <Text style={S.h3}>Report details</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close report details"
              onPress={() => setSelected(undefined)}
              style={{ padding: 10 }}
            >
              <Icon name="close" size={24} />
            </Pressable>
          </View>
          {report && (
            <ScrollView
              contentContainerStyle={{
                padding: 24,
                paddingBottom: 40,
                gap: 20,
              }}
            >
              <View style={S.between}>
                <Text style={[S.h2, { flex: 1 }]}>{report.product}</Text>
                <Badge
                  text={
                    report.status === "investigating"
                      ? "In review"
                      : report.status
                  }
                />
              </View>
              <Text style={S.small}>
                Submitted {new Date(report.date).toLocaleString()}
              </Text>
              {!!report.agency && (
                <Text style={S.small}>Certifying body: {report.agency}</Text>
              )}
              {!!report.code && (
                <View style={{ gap: 5 }}>
                  <Text style={S.h3}>Product code</Text>
                  <Text selectable style={S.text}>
                    {report.code}
                  </Text>
                </View>
              )}
              <View style={{ gap: 8 }}>
                <Text style={S.h3}>What you reported</Text>
                <Text selectable style={S.text}>
                  {report.description}
                </Text>
              </View>
              {!!report.photo && (
                <ReportPhoto uri={report.photo} product={report.product} />
              )}
              <ReportHistory key={report.id} report={report} />
            </ScrollView>
          )}
        </SafeAreaView>
      </Modal>
    </View>
  );
}
