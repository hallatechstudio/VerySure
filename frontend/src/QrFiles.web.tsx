import React, { useEffect, useState } from "react";
import { Image, Text, View } from "react-native";
import QRCode from "qrcode";
import { api } from "./api";
import { Button, C, S } from "./theme";
export type ImportedQr = { photoId: string; value: string };
export function QrImport({
  onCodes,
  onBusy,
}: {
  onCodes: (values: ImportedQr[]) => void;
  onBusy?: (busy: boolean) => void;
}) {
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ gap: 12 }}>
      <Text style={S.h3}>Upload existing QR images</Text>
      <Text style={S.small}>
        Choose up to 30 PNG, JPEG or WebP images, up to 5 MB each. Use one QR
        code per image. The server reads and stores the images with their exact
        QR values.
      </Text>
      {React.createElement("input", {
        type: "file",
        multiple: true,
        accept: "image/png,image/jpeg,image/webp",
        disabled: busy,
        "aria-label": "Upload existing QR images",
        style: {
          fontFamily: "inherit",
          padding: 12,
          border: `1px solid ${C.line}`,
          borderRadius: 12,
          background: C.cream,
        },
        onChange: async (event: React.ChangeEvent<HTMLInputElement>) => {
          const files = Array.from(event.target.files || []);
          event.target.value = "";
          if (!files.length) return;
          setBusy(true);
          onBusy?.(true);
          setFeedback("");
          onCodes([]);
          try {
            if (files.length > 30)
              throw new Error("Choose at most 30 QR images at a time.");
            if (files.some((file) => file.size > 5 * 1024 * 1024))
              throw new Error("Each QR image must be no larger than 5 MB.");
            const values: ImportedQr[] = [];
            for (const file of files) {
              const form = new FormData();
              form.append("file", file);
              values.push(
                await api<ImportedQr>(
                  "/api/manufacturer/qr-images",
                  "POST",
                  form,
                ),
              );
            }
            if (
              new Set(values.map((item) => item.value)).size !== values.length
            )
              throw new Error(
                "Duplicate QR values found. Choose images with unique codes.",
              );
            onCodes(values);
            setFeedback(
              `${values.length} QR images uploaded. Review and submit the batch for approval.`,
            );
          } catch (e) {
            setFeedback((e as Error).message);
          } finally {
            setBusy(false);
            onBusy?.(false);
          }
        },
      })}
      {!!feedback && (
        <Text accessibilityRole="alert" style={S.text}>
          {feedback}
        </Text>
      )}
    </View>
  );
}
export function QrImage({ value, photo }: { value: string; photo?: string }) {
  const [uri, setUri] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setUri("");
    setError("");
    QRCode.toDataURL(value, {
      width: 240,
      margin: 3,
      errorCorrectionLevel: "M",
    })
      .then((data) => {
        if (active) setUri(data);
      })
      .catch(() => {
        if (active) setError("This value cannot be rendered as a QR image.");
      });
    return () => {
      active = false;
    };
  }, [value]);
  return (
    <View style={{ gap: 10, alignItems: "center" }}>
      {!!uri && (
        <>
          <Image
            accessibilityLabel={`QR code for ${value}`}
            source={{ uri: photo || uri }}
            style={{ width: 180, height: 180 }}
            resizeMode="contain"
          />
          {React.createElement(
            "a",
            {
              href: uri,
              download: "verysure-qr.png",
              style: { color: C.red, fontSize: 13, fontFamily: "inherit" },
            },
            "Download QR image",
          )}
        </>
      )}
      {!!error && <Text style={[S.small, { color: C.red }]}>{error}</Text>}
    </View>
  );
}
export function QrExport({
  values,
  batch,
}: {
  values: string[];
  batch: string;
}) {
  return (
    <Button
      secondary
      title="Download this page as CSV"
      disabled={!values.length}
      onPress={() => {
        const csv =
          "code\r\n" +
          values
            .map(
              (value) =>
                `"${(/^\s*[=+@\-]/.test(value) ? "'" + value : value).replaceAll('"', '""')}"`,
            )
            .join("\r\n");
        const url = URL.createObjectURL(
          new Blob([csv], { type: "text/csv;charset=utf-8" }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = `${batch.replace(/[^\w-]/g, "_")}-qr-codes.csv`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }}
    />
  );
}
