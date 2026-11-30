import React from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Button, C, S } from "./theme";
export function MobileListFooter({
  list,
  label = "Load older records",
}: {
  list: {
    busy: boolean;
    error: string;
    hasMore: boolean;
    more: () => Promise<void>;
    refresh: () => Promise<void>;
  };
  label?: string;
}) {
  return (
    <View style={{ gap: 10 }}>
      {list.busy && (
        <View style={S.row}>
          <ActivityIndicator color={C.red} />
          <Text style={S.small}>Loading records…</Text>
        </View>
      )}
      {!!list.error && (
        <>
          <Text accessibilityRole="alert" style={[S.text, { color: C.red }]}>
            {list.error}
          </Text>
          <Button
            secondary
            title="Retry loading"
            busy={list.busy}
            onPress={list.refresh}
          />
        </>
      )}
      {list.hasMore && (
        <Button secondary title={label} busy={list.busy} onPress={list.more} />
      )}
    </View>
  );
}
