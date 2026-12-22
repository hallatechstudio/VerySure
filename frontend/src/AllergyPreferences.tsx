import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { api } from "./api";
import { Button, C, Field, S } from "./theme";

export function AllergyPreferences({
  initial,
  onSaved,
}: {
  initial?: string[];
  onSaved?: (allergies: string[]) => void;
}) {
  const [allergies, setAllergies] = useState<string[] | undefined>(initial);
  const [entry, setEntry] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function load() {
    setError("");
    try {
      setAllergies(
        (await api<{ allergies: string[] }>("/api/allergy-preferences"))
          .allergies,
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    if (!initial) void load();
  }, []);
  function entries() {
    const value = entry.normalize("NFKC").trim().toLowerCase();
    if (value.length > 80)
      throw new Error("Use at most 80 characters for an allergy.");
    if (value && !/[\p{L}\p{N}]/u.test(value))
      throw new Error("Enter an allergy name.");
    const next = [
      ...new Set([...(allergies || []), ...(value ? [value] : [])]),
    ];
    if (next.length > 30) throw new Error("You can save up to 30 allergies.");
    return next;
  }
  return (
    <View style={[S.card, { gap: 16 }]}>
      <Text style={S.h2}>My allergies</Text>
      <Text style={S.text}>
        Save your allergies once. They will be checked automatically against
        manufacturer declarations when you scan a product. You can edit or
        remove them here at any time.
      </Text>
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: C.red }}>
          {error}
        </Text>
      )}
      {allergies === undefined ? (
        <Button title="Load my allergies" onPress={load} secondary />
      ) : (
        <>
          {allergies.map((allergy, index) => (
            <View key={allergy} style={[S.between, { gap: 12 }]}>
              <Text style={[S.text, { flex: 1 }]}>{allergy}</Text>
              <Button
                secondary
                title={`Remove ${allergy}`}
                disabled={busy}
                onPress={() => {
                  setAllergies((values) =>
                    values!.filter((_, i) => i !== index),
                  );
                  setMessage("");
                }}
              />
            </View>
          ))}
          {!allergies.length && (
            <Text style={S.small}>No allergies saved.</Text>
          )}
          <Field
            label="Add an allergy"
            placeholder="e.g. coconut"
            maxLength={80}
            value={entry}
            editable={!busy}
            onChangeText={(value) => {
              setEntry(value);
              setMessage("");
            }}
          />
          <Button
            secondary
            title="Add allergy"
            disabled={busy || !entry.trim()}
            onPress={() => {
              try {
                setAllergies(entries());
                setEntry("");
                setError("");
                setMessage("");
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          />
          <Button
            title="Save allergies"
            busy={busy}
            onPress={async () => {
              setBusy(true);
              setError("");
              setMessage("");
              try {
                const saved = await api<{ allergies: string[] }>(
                  "/api/allergy-preferences",
                  "PUT",
                  { allergies: entries() },
                );
                setAllergies(saved.allergies);
                setEntry("");
                setMessage("Allergies saved. Future scans will use this list.");
                onSaved?.(saved.allergies);
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          />
        </>
      )}
      {!!message && (
        <Text accessibilityLiveRegion="polite" style={S.small}>
          {message}
        </Text>
      )}
      <Text style={S.small}>
        Your saved list is private to your account. Declaration matching cannot
        confirm that a product is safe for an allergy.
      </Text>
    </View>
  );
}
