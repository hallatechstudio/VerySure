import React from "react";
import { Text } from "react-native";
import { S } from "./theme";
export type ImportedQr = {
  photoId?: string;
  value: string;
  type?: "qr" | "barcode";
  format?: string;
  reference?: { source?: string; filename?: string };
};
export function QrImport(_props: {
  initialCodes?: ImportedQr[];
  onCodes: (values: ImportedQr[]) => void;
  onBusy?: (busy: boolean) => void;
}) {
  return <Text style={S.small}>Upload QR images from the web dashboard.</Text>;
}
export function QrImage({
  value,
}: {
  value: string;
  photo?: string;
  type?: string;
  format?: string;
}) {
  return (
    <Text selectable style={S.small}>
      {value}
    </Text>
  );
}
export function QrExport(_props: { values: string[]; batch: string }) {
  return null;
}
