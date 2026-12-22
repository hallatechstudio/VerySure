import React from "react";
import { Linking, View } from "react-native";
import { ReferencePictures, type ReferencePicture } from "./ReferencePictures";
import { Button } from "./theme";
export type CompanyDocument = ReferencePicture & { filename?: string };
export function CompanyDocuments(props: {
  value: CompanyDocument[];
  onChange: (value: CompanyDocument[]) => void;
  onBusy?: (busy: boolean) => void;
}) {
  return <ReferencePictures {...props} />;
}
export function DocumentLinks({ urls }: { urls: string[] }) {
  return (
    <View style={{ gap: 8 }}>
      {urls.map((url, index) => (
        <Button
          key={url}
          title={`Open supporting document ${index + 1}`}
          secondary
          onPress={() => {
            void Linking.openURL(url);
          }}
        />
      ))}
    </View>
  );
}
