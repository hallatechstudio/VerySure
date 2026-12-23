import React from "react";
import { Alert, Linking, Platform, Pressable, Text, View } from "react-native";
import { C, S } from "./theme";

const documents = [
  { label: "Privacy policy", path: "/privacy.html" },
  { label: "Terms and conditions", path: "/terms.html" },
];

export function LegalLinks() {
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "center",
        alignItems: "center",
        gap: 8,
      }}
    >
      {documents.map(({ label, path }) =>
        Platform.OS === "web" ? (
          <a
            key={path}
            href={path}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              color: C.red,
              fontSize: 13,
              textAlign: "center",
              padding: 8,
              textUnderlineOffset: 3,
            }}
          >
            {label}
          </a>
        ) : (
          <Pressable
            key={path}
            accessibilityRole="link"
            accessibilityLabel={`Read the VerySure ${label.toLowerCase()} in your browser`}
            onPress={() => {
              void Linking.openURL(`https://verysureapp.com${path}`).catch(
                () => {
                  Alert.alert(
                    "Unable to open page",
                    `Open https://verysureapp.com${path} in your browser.`,
                  );
                },
              );
            }}
            style={{ padding: 10 }}
          >
            <Text
              style={[
                S.small,
                { color: C.red, textDecorationLine: "underline" },
              ]}
            >
              {label}
            </Text>
          </Pressable>
        ),
      )}
    </View>
  );
}
