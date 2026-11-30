import React from "react";
import { Text } from "react-native";
import { S } from "./theme";
export type ReferencePicture = { id: string; uri: string };
export function ReferencePictures(_props: {
  value: ReferencePicture[];
  onChange: (value: ReferencePicture[]) => void;
  onBusy?: (busy: boolean) => void;
}) {
  return (
    <Text style={S.small}>
      Manage reference pictures from the web dashboard.
    </Text>
  );
}
