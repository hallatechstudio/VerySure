import React, { useEffect, useState } from "react";
import { Image, Text, View } from "react-native";
import QRCode from "qrcode";
import { api, NetworkError } from "./api";
import { Button, C, S } from "./theme";
export type ImportedQr = {
  photoId?: string;
  value: string;
  type?: "qr" | "barcode";
  format?: string;
  reference?: { source?: string; filename?: string };
};
export function QrImport({
  onCodes,
  onBusy,
  initialCodes = [],
}: {
  onCodes: (values: ImportedQr[]) => void;
  onBusy?: (busy: boolean) => void;
  initialCodes?: ImportedQr[];
}) {
  const [values, setValues] = useState<ImportedQr[]>(initialCodes);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  return (
    <View style={{ gap: 12 }}>
      <Text style={S.h3}>Import QR codes or barcodes</Text>
      <Text style={S.small}>
        Select PNG, JPEG or WebP images, up to 5 MB each. Images are decoded one
        by one; only values, formats and reference details are kept. A shared
        batch code only needs to be imported once.
      </Text>
      {React.createElement("input", {
        type: "file",
        multiple: true,
        accept: "image/png,image/jpeg,image/webp",
        disabled: busy,
        "aria-label": "Import code images",
        onChange: async (event: React.ChangeEvent<HTMLInputElement>) => {
          const files = Array.from(event.target.files || []);
          event.target.value = "";
          if (!files.length) return;
          setBusy(true);
          onBusy?.(true);
          const accumulated = [...values];
          const failures: string[] = [];
          try {
            for (let index = 0; index < files.length; index++) {
              const file = files[index];
              setFeedback(`Reading ${index + 1} of ${files.length} images…`);
              if (file.size > 5 * 1024 * 1024) {
                failures.push(`${file.name}: larger than 5 MB`);
                continue;
              }
              try {
                let code: ImportedQr | undefined;
                for (let attempt = 0; attempt < 5; attempt++) {
                  try {
                    const form = new FormData();
                    form.append("file", file);
                    code = await api<ImportedQr>(
                      "/api/manufacturer/code-images",
                      "POST",
                      form,
                    );
                    break;
                  } catch (e) {
                    if (
                      e instanceof NetworkError &&
                      e.status === 429 &&
                      attempt < 4
                    ) {
                      setFeedback(
                        "Waiting briefly before continuing this import…",
                      );
                      await new Promise((resolve) =>
                        setTimeout(resolve, 15000),
                      );
                    } else throw e;
                  }
                }
                if (
                  code &&
                  !accumulated.some((item) => item.value === code!.value)
                )
                  accumulated.push(code);
                setValues([...accumulated]);
                onCodes([...accumulated]);
              } catch (e) {
                failures.push(`${file.name}: ${(e as Error).message}`);
              }
            }
            setFeedback(
              `${accumulated.length} distinct codes ready. ${failures.length ? failures.slice(0, 3).join("; ") : "Repeated batch values were kept once."}`,
            );
          } finally {
            setBusy(false);
            onBusy?.(false);
          }
        },
      })}
      {!!feedback && (
        <Text accessibilityRole="alert" style={S.small}>
          {feedback}
        </Text>
      )}
    </View>
  );
}
export function QrImage({
  value,
  photo,
  type = "qr",
  format,
}: {
  value: string;
  photo?: string;
  type?: string;
  format?: string;
}) {
  const [uri, setUri] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setUri("");
    setError("");
    if (photo) {
      setUri(photo);
      return () => {
        active = false;
      };
    }
    const image =
      type === "barcode"
        ? api<{ dataUrl: string }>(
            `/api/manufacturer/code-render?value=${encodeURIComponent(value)}`,
          ).then((result) => result.dataUrl)
        : QRCode.toDataURL(value, {
            width: 240,
            margin: 3,
            errorCorrectionLevel: "M",
          });
    image
      .then((data) => {
        if (active) setUri(data);
      })
      .catch(() => {
        if (active) setError("This code could not be rendered.");
      });
    return () => {
      active = false;
    };
  }, [value, photo, type, format]);
  return (
    <View style={{ gap: 10, alignItems: "center" }}>
      {!!uri && (
        <>
          <Image
            accessibilityLabel={`Product code for ${value}`}
            source={{ uri: photo || uri }}
            style={{
              width: type === "barcode" ? 300 : 180,
              maxWidth: "100%",
              height: type === "barcode" ? 120 : 180,
            }}
            resizeMode="contain"
          />
          {React.createElement(
            "a",
            {
              href: uri,
              download: photo ? undefined : "product-code.png",
              target: photo ? "_blank" : undefined,
              rel: "noopener noreferrer",
              style: { color: C.red, fontSize: 13, fontFamily: "inherit" },
            },
            photo ? "View original QR image" : "Download code preview",
          )}
        </>
      )}
      <Text style={S.small}>
        {photo
          ? "Original imported QR image. No replacement label is required."
          : "Preview generated from the registered code value. The underlying value is unchanged."}
      </Text>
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
