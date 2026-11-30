import React from "react";
import { Text } from "react-native";
import { S } from "./theme";
export type ImportedQr = { photoId: string; value: string };
export function QrImport(_props: {
  onCodes: (values: ImportedQr[]) => void;
  onBusy?: (busy: boolean) => void;
}) {
  return <Text style={S.small}>Upload QR images from the web dashboard.</Text>;
}
export function QrImage({ value }: { value: string; photo?: string }) {
  return (
    <Text selectable style={S.small}>
      {value}
    </Text>
  );
}
export function QrExport(_props: { values: string[]; batch: string }) {
  return null;
}
