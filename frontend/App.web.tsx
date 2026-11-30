import React from "react";
import { ActivityIndicator, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import {
  useFonts,
  SpaceGrotesk_400Regular,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold,
} from "@expo-google-fonts/space-grotesk";
import { StoreProvider } from "./src/store";
import { Dashboard } from "./src/web/Dashboard";
import { C } from "./src/theme";
export default function WebApp() {
  const [loaded, error] = useFonts({
    SpaceGrotesk_400Regular,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
  });
  if (!loaded && !error)
    return (
      <View
        style={{ flex: 1, backgroundColor: C.cream, justifyContent: "center" }}
      >
        <ActivityIndicator color={C.red} />
      </View>
    );
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <Dashboard />
      </StoreProvider>
    </SafeAreaProvider>
  );
}
