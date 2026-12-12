import React from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useStore } from "../store";
import { Landing } from "./Landing";
import { Auth } from "../Auth";
import { ADMIN_PORTAL } from "../api";
import { AdminDashboard } from "./AdminDashboard";
import { PartnerDashboard } from "./PartnerDashboard";
import { Brand, Button, C, S } from "../theme";
import { PasswordSetup } from "../ChangePassword";
import { AcceptInvitation } from "./AcceptInvitation";

export function Dashboard() {
  const { user, ready, logout } = useStore();
  if (window.location.pathname === "/accept-invite")
    return <AcceptInvitation />;
  if (!ready)
    return (
      <View
        style={{ flex: 1, backgroundColor: C.cream, justifyContent: "center" }}
      >
        <ActivityIndicator color={C.red} />
      </View>
    );
  if (!user)
    return ADMIN_PORTAL ? (
      <ScrollView
        style={{ backgroundColor: C.cream }}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          alignItems: "center",
          padding: 24,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View
          style={{
            width: "100%",
            maxWidth: 460,
            borderRadius: 22,
            borderWidth: 1,
            borderColor: C.line,
            backgroundColor: "#F5F0E7",
            overflow: "hidden",
          }}
        >
          <Auth dashboard loginOnly />
        </View>
      </ScrollView>
    ) : (
      <Landing />
    );
  if (user.mustChangePassword) return <PasswordSetup />;
  if (user.role === "admin") return <AdminDashboard />;
  if (user.role === "manufacturer" || user.role === "monitor")
    return <PartnerDashboard key={user.id} />;
  return (
    <View style={[S.body, { maxWidth: 600, alignSelf: "center" }]}>
      <Brand />
      <Text style={S.h1}>Use the mobile app.</Text>
      <Text style={S.text}>
        Consumer, retailer and wholesaler accounts use the Verysure mobile
        application for free QR verification.
      </Text>
      <Button
        title="Sign out"
        onPress={() => {
          void logout();
        }}
      />
    </View>
  );
}
