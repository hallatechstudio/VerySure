import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useStore } from "./store";
import { Button, C, Icon, S } from "./theme";
import { api, imageUrl } from "./api";

export function ReportPhoto({
  uri,
  product,
  onRefresh,
}: {
  uri: string;
  product: string;
  onRefresh?: () => Promise<void>;
}) {
  const { refresh } = useStore();
  const [opened, setOpened] = useState(false);
  const [resolvedUri, setResolvedUri] = useState(imageUrl(uri));
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    setResolvedUri(imageUrl(uri));
    setFailed(false);
    setLoading(true);
    setFeedback("");
  }, [uri]);
  const image = (full: boolean) => (
    <View
      style={
        full
          ? { flex: 1, justifyContent: "center" }
          : { height: 200, backgroundColor: C.sand }
      }
    >
      {!failed && (
        <Image
          source={{ uri: resolvedUri }}
          resizeMode="contain"
          style={{ width: "100%", height: "100%" }}
          accessibilityLabel={`Submitted photo of ${product}`}
          onLoadStart={() => setLoading(true)}
          onLoad={() => setLoading(false)}
          onError={() => {
            setFailed(true);
            setLoading(false);
          }}
        />
      )}
      {loading && !failed && (
        <ActivityIndicator
          color={full ? "white" : C.red}
          style={{ position: "absolute", alignSelf: "center" }}
        />
      )}
      {failed && (
        <View style={{ padding: 24, gap: 12, alignItems: "center" }}>
          <Icon
            name="image-outline"
            color={full ? "white" : C.muted}
            size={30}
          />
          <Text
            style={[
              S.text,
              { textAlign: "center", color: full ? "white" : C.muted },
            ]}
          >
            The photo could not load. Refresh its secure link and try again.
          </Text>
          <Button
            secondary
            title="Reload photo"
            busy={refreshing}
            onPress={async () => {
              setRefreshing(true);
              setFeedback("");
              try {
                const photoId = new URL(uri).pathname.match(
                  /\/api\/photos\/([a-f0-9-]+)$/i,
                )?.[1];
                if (photoId) {
                  const result = await api<{ url: string }>(
                    `/api/photos/${photoId}/link`,
                  );
                  setResolvedUri(imageUrl(result.url));
                  setFailed(false);
                  setLoading(true);
                } else if (onRefresh) await onRefresh();
                else await refresh();
              } catch (e) {
                setFeedback((e as Error).message);
              } finally {
                setRefreshing(false);
              }
            }}
          />
          {!!feedback && (
            <Text
              accessibilityRole="alert"
              style={[S.small, { color: full ? "white" : C.red }]}
            >
              {feedback}
            </Text>
          )}
        </View>
      )}
    </View>
  );
  return (
    <>
      <View
        style={{
          borderWidth: 1,
          borderColor: C.line,
          borderRadius: 16,
          overflow: "hidden",
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`View full photo of ${product}`}
          onPress={() => setOpened(true)}
        >
          {image(false)}
          <View style={[S.between, { padding: 12, backgroundColor: C.paper }]}>
            <View style={S.row}>
              <Icon name="image-outline" size={18} />
              <Text style={S.small}>Attached photo</Text>
            </View>
            <View style={[S.row, { gap: 6 }]}>
              <Text style={[S.small, { color: C.red }]}>Tap to view</Text>
              <Icon name="expand-outline" size={18} color={C.red} />
            </View>
          </View>
        </Pressable>
      </View>
      <Modal
        visible={opened}
        animationType="fade"
        onRequestClose={() => setOpened(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: "#151515" }}>
          <View style={[S.between, { padding: 20 }]}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[S.h3, { color: "white" }]}>{product}</Text>
              <Text style={[S.small, { color: "#D6C2B5" }]}>
                Submitted report photo
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close photo"
              onPress={() => setOpened(false)}
              style={{ padding: 12 }}
            >
              <Icon name="close" size={26} color="white" />
            </Pressable>
          </View>
          {opened && image(true)}
        </SafeAreaView>
      </Modal>
    </>
  );
}
