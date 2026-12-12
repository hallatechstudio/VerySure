import React, { useState } from "react";
import { Text, View } from "react-native";
import { api } from "./api";
import { useStore } from "./store";
import type { Report } from "./domain";
import { Button, Field, S } from "./theme";
type Update = {
  id: string;
  status: string;
  note?: string;
  actorId?: string;
  assignedToId?: string;
  createdAt: string;
};
export function ReportHistory({ report }: { report: Report }) {
  const { user, request } = useStore();
  const oversight = ["admin", "monitor"].includes(user!.role);
  const [items, setItems] = useState<Update[]>([]);
  const [opened, setOpened] = useState(false);
  const [note, setNote] = useState("");
  const [assignee, setAssignee] = useState(report.assignedToId || "");
  const [officers, setOfficers] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function load() {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ items: Update[] }>(
        `/api/reports/${report.id}/history`,
      );
      setItems(result.items);
      setOpened(true);
      if (oversight)
        setOfficers(
          (
            await api<{ items: { id: string; name: string }[] }>(
              "/api/reports/assignees",
            )
          ).items,
        );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 12 }}>
      {oversight && (
        <Text style={S.small}>
          Assigned reviewer: {report.assignedToId || "Unassigned"}
        </Text>
      )}
      <Button
        secondary
        title={opened ? "Refresh case history" : "Open case history"}
        busy={busy}
        onPress={load}
      />
      {opened && (
        <>
          <Text style={S.small}>
            Submitted {new Date(report.date).toLocaleString()}
          </Text>
          {!items.length && <Text style={S.small}>No review updates yet.</Text>}
          {items.map((item) => (
            <View key={item.id} style={S.card}>
              <Text style={S.h3}>{item.status}</Text>
              <Text style={S.small}>
                {new Date(item.createdAt).toLocaleString()}
                {item.actorId ? ` · Reviewer ${item.actorId}` : ""}
              </Text>
              {!!item.note && <Text style={S.text}>{item.note}</Text>}
              {oversight && (
                <Text style={S.small}>
                  Assigned to: {item.assignedToId || "Unassigned"}
                </Text>
              )}
            </View>
          ))}
          {oversight && (
            <>
              <Text style={S.h3}>Internal investigation note</Text>
              <Text style={S.small}>
                Notes and assignments are visible only to certifying body and
                Admin. Status changes are shared with the reporter.
              </Text>
              <Field
                label="Case note"
                value={note}
                onChangeText={setNote}
                multiline
              />
              <Text style={S.small}>Assign reviewer</Text>
              <Button
                secondary
                title={assignee ? "Leave unassigned" : "Unassigned ✓"}
                onPress={() => setAssignee("")}
              />
              {officers.map((officer) => (
                <Button
                  secondary
                  key={officer.id}
                  title={`${officer.name}${officer.id === assignee ? " ✓" : ""}`}
                  onPress={() => setAssignee(officer.id)}
                />
              ))}
              <Button
                title="Save investigation details"
                busy={busy}
                onPress={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await request(`/api/reports/${report.id}/status`, "PATCH", {
                      status: report.status,
                      expectedStatus: report.status,
                      note,
                      assignedToId: assignee || null,
                    });
                    setNote("");
                    await load();
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            </>
          )}
        </>
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={S.text}>
          {error}
        </Text>
      )}
    </View>
  );
}
