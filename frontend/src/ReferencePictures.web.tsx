import React, { useState } from "react";
import { Text, View } from "react-native";
import { api } from "./api";
import { Button, S } from "./theme";
import { ReportPhoto } from "./ReportPhoto";
export type ReferencePicture = { id: string; uri: string };
export function ReferencePictures({
  value,
  onChange,
  onBusy,
}: {
  value: ReferencePicture[];
  onChange: (value: ReferencePicture[]) => void;
  onBusy?: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <View style={{ gap: 12 }}>
      <Text style={S.small}>
        Up to 6 PNG, JPEG or WebP pictures, 5 MB each. Click a picture to
        enlarge it.
      </Text>
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        disabled={busy}
        aria-label="Upload reference pictures"
        onChange={async (event) => {
          const files = Array.from(event.target.files || []);
          event.target.value = "";
          if (!files.length) return;
          if (
            files.length + value.length > 6 ||
            files.some((file) => file.size > 5 * 1024 * 1024)
          ) {
            setError("Choose at most 6 pictures in total, up to 5 MB each.");
            return;
          }
          setBusy(true);
          onBusy?.(true);
          setError("");
          const uploaded = [...value];
          try {
            for (const file of files) {
              const form = new FormData();
              form.append("file", file);
              const result = await api<{ photoId: string; url: string }>(
                "/api/photos",
                "POST",
                form,
              );
              uploaded.push({ id: result.photoId, uri: result.url });
              onChange([...uploaded]);
            }
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
            onBusy?.(false);
          }
        }}
      />
      {busy && <Text style={S.small}>Uploading pictures…</Text>}
      {!!error && (
        <Text accessibilityRole="alert" style={S.text}>
          {error}
        </Text>
      )}
      {value.map((picture) => (
        <View key={picture.id} style={{ gap: 8 }}>
          <ReportPhoto
            uri={picture.uri}
            product="reference picture"
            onRefresh={async () => {
              const result = await api<{ url: string }>(
                `/api/photos/${picture.id}/link`,
              );
              onChange(
                value.map((item) =>
                  item.id === picture.id ? { ...item, uri: result.url } : item,
                ),
              );
            }}
          />
          <Button
            secondary
            title="Remove picture"
            disabled={busy}
            onPress={() =>
              onChange(value.filter((item) => item.id !== picture.id))
            }
          />
        </View>
      ))}
    </View>
  );
}
