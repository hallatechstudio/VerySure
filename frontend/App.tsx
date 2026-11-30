import React, { useState } from "react";
import {
  ActivityIndicator,
  AppState,
  RefreshControl,
  Linking,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import {
  useFonts,
  SpaceGrotesk_400Regular,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold,
} from "@expo-google-fonts/space-grotesk";
import { StoreProvider, useStore } from "./src/store";
import { Auth } from "./src/Auth";
import { Scanner, Result } from "./src/Scanner";
import { Wallet } from "./src/Wallet";
import { Alerts, History, Messages, Profile, Reports } from "./src/Activity";
import type { MessageContext } from "./src/Activity";
import { ReportPhoto } from "./src/ReportPhoto";
import { money, roles, Verification } from "./src/domain";
import { Badge, Brand, Button, C, Icon, S } from "./src/theme";

type Screen =
  | "Home"
  | "Verify"
  | "History"
  | "Wallet"
  | "More"
  | "Report"
  | "Messages"
  | "Alerts"
  | "Profile"
  | "Result";
function Home({
  go,
  open,
}: {
  go: (s: Screen) => void;
  open: (v: Verification) => void;
}) {
  const { state, user, stats } = useStore();
  const wallet = state.wallets[user!.id];
  const history = state.verifications.filter((v) => v.userId === user!.id);
  const isBuyer = ["consumer", "retailer", "wholesaler"].includes(user!.role);
  const isRetailer = ["retailer", "wholesaler"].includes(user!.role);
  return (
    <View style={{ gap: 25 }}>
      <View style={{ gap: 8 }}>
        <Text style={S.eyebrow}>
          {isRetailer
            ? "BUSINESS VERIFICATION WORKSPACE"
            : "A SAFER EVERYDAY STARTS WITH YOU"}
        </Text>
        <Text style={S.h1}>
          {isRetailer
            ? user!.company || "Your stock desk"
            : `Hello, ${user!.name.split(" ")[0]}`}
          <Text style={{ color: C.red }}>.</Text>
        </Text>
        <Text style={S.text}>
          {isRetailer
            ? "Verify deliveries. Protect your customers and your business."
            : isBuyer
              ? "A little certainty goes a long way."
              : "Welcome to your Verysure workspace."}
        </Text>
      </View>
      <Pressable
        onPress={() => go("Verify")}
        style={({ pressed }) => ({
          borderRadius: 24,
          padding: 25,
          backgroundColor: C.ink,
          minHeight: 255,
          overflow: "hidden",
          opacity: pressed ? 0.9 : 1,
        })}
      >
        <View
          style={{
            position: "absolute",
            right: -40,
            top: -18,
            width: 220,
            height: 220,
            borderRadius: 110,
            borderWidth: 1,
            borderColor: "#63402D",
            transform: [{ rotate: "30deg" }],
          }}
        />
        <View
          style={{
            position: "absolute",
            right: -10,
            top: 8,
            width: 165,
            height: 165,
            borderRadius: 83,
            borderWidth: 1,
            borderColor: "#63402D",
          }}
        />
        <View
          style={{
            position: "absolute",
            right: 22,
            top: 40,
            width: 100,
            height: 100,
            borderRadius: 50,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "#3D2114",
          }}
        >
          <Icon
            name={
              isRetailer
                ? "storefront-outline"
                : isBuyer
                  ? "scan-outline"
                  : "shield-checkmark-outline"
            }
            size={47}
            color="#DFBBA1"
          />
        </View>
        <Text
          style={[
            S.small,
            { color: "#D3A98D", letterSpacing: 2, marginBottom: 20 },
          ]}
        >
          {isRetailer
            ? "BEFORE IT REACHES YOUR SHELVES"
            : isBuyer
              ? "BEFORE YOU BUY"
              : "YOUR ROLE. YOUR IMPACT."}
        </Text>
        <Text
          style={[
            S.h1,
            { color: C.cream, fontSize: 31, lineHeight: 35, maxWidth: 210 },
          ]}
        >
          {isRetailer
            ? "Check your stock.\nProtect your name."
            : isBuyer
              ? "Good products.\nNo guesswork."
              : "Build trust.\nEvery day."}
        </Text>
        <Text
          style={[
            S.text,
            { color: "#C9B7A9", marginTop: 12, maxWidth: 210, fontSize: 12 },
          ]}
        >
          {isRetailer
            ? "Check individual product codes before accepting deliveries or selling stock."
            : isBuyer
              ? "Scan a product code. Know what’s in your hands."
              : roles.find((r) => r.value === user!.role)?.description}
        </Text>
        <View style={[S.between, { marginTop: 23 }]}>
          <Text style={[S.h3, { color: "white", fontSize: 14 }]}>
            {isRetailer
              ? "Verify stock"
              : isBuyer
                ? "Verify a product"
                : "Open workspace"}
          </Text>
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: C.red,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="arrow-forward" color="white" size={18} />
          </View>
        </View>
      </Pressable>
      {isRetailer && (
        <View style={{ gap: 12 }}>
          <View style={S.between}>
            <Text style={S.h3}>Stock verification overview</Text>
            <Text style={S.small}>All recorded checks</Text>
          </View>
          <View style={[S.row, { gap: 10 }]}>
            {[
              {
                label: "Checked",
                value: stats?.checks ?? history.length,
                color: C.ink,
              },
              {
                label: "Genuine",
                value:
                  stats?.genuine ??
                  history.filter((v) => v.verdict === "GENUINE").length,
                color: C.green,
              },
              {
                label: "Needs review",
                value: stats
                  ? stats.checks - stats.genuine
                  : history.filter((v) => v.verdict !== "GENUINE").length,
                color: C.amber,
              },
            ].map((item) => (
              <View
                key={item.label}
                style={[S.card, { flex: 1, padding: 12, gap: 6 }]}
              >
                <Text style={[S.h2, { color: item.color }]}>{item.value}</Text>
                <Text style={S.small}>{item.label}</Text>
              </View>
            ))}
          </View>
        </View>
      )}
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Pressable
          style={[S.card, { flex: 1, padding: 17 }]}
          onPress={() => go("Wallet")}
        >
          <View style={S.between}>
            <Icon name="wallet-outline" size={21} color={C.muted} />
            <Icon name="arrow-up-right-box-outline" size={13} color={C.muted} />
          </View>
          <Text style={[S.h2, { marginTop: 6 }]}>
            {money(wallet.balanceKobo)}
          </Text>
          <Text style={S.small}>Wallet balance</Text>
        </Pressable>
        <View
          style={[
            S.card,
            {
              flex: 1,
              padding: 17,
              backgroundColor: "#EFF3E9",
              borderColor: "#DFE7D6",
            },
          ]}
        >
          <Icon name="shield-checkmark-outline" size={21} color={C.green} />
          <Text style={[S.h2, { color: C.green, marginTop: 6 }]}>
            Unlimited
          </Text>
          <Text style={S.small}>Free QR verification</Text>
        </View>
      </View>
      <View style={{ gap: 16 }}>
        <Text style={S.h2}>
          {isRetailer ? "Your business tools" : "Here to help you"}
        </Text>
        <View
          style={
            isRetailer
              ? { flexDirection: "row", flexWrap: "wrap", gap: 12 }
              : S.row
          }
        >
          {(isRetailer
            ? [
                {
                  label: "Stock checks",
                  icon: "clipboard-outline",
                  screen: "History",
                },
                {
                  label: "Report stock",
                  icon: "flag-outline",
                  screen: "Report",
                },
                {
                  label: "Manufacturers",
                  icon: "business-outline",
                  screen: "Messages",
                },
                {
                  label: "Business profile",
                  icon: "storefront-outline",
                  screen: "Profile",
                },
              ]
            : [
                {
                  label: "Report a concern",
                  icon: "flag-outline",
                  screen: "Report",
                },
                {
                  label: "Messages",
                  icon: "chatbubbles-outline",
                  screen: "Messages",
                },
                {
                  label: "Your profile",
                  icon: "person-outline",
                  screen: "Profile",
                },
              ]
          ).map((item) => (
            <Pressable
              key={item.label}
              onPress={() => go(item.screen as Screen)}
              style={
                isRetailer
                  ? [
                      S.card,
                      {
                        flexBasis: "46%",
                        flexGrow: 1,
                        alignItems: "center",
                        gap: 10,
                        padding: 16,
                      },
                    ]
                  : { flex: 1, alignItems: "center", gap: 10 }
              }
            >
              <View
                style={[
                  S.iconBox,
                  {
                    width: 55,
                    height: 55,
                    borderRadius: 18,
                    backgroundColor: C.paper,
                    borderWidth: 1,
                    borderColor: C.line,
                  },
                ]}
              >
                <Icon name={item.icon} size={23} />
              </View>
              <Text style={[S.small, { color: C.ink }]}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={{ gap: 14 }}>
        <View style={S.between}>
          <Text style={S.h2}>
            {isRetailer ? "Recent stock checks" : "Recent checks"}
          </Text>
          <Pressable onPress={() => go("History")}>
            <Text style={[S.small, { color: C.red }]}>View all →</Text>
          </Pressable>
        </View>
        {history.length ? (
          history.slice(0, 3).map((v) => (
            <Pressable
              key={v.id}
              onPress={() => open(v)}
              style={[S.card, S.row, { padding: 15 }]}
            >
              <View
                style={[
                  S.iconBox,
                  {
                    backgroundColor: v.verdict === "GENUINE" ? C.mint : C.rose,
                  },
                ]}
              >
                <Icon
                  name={
                    v.verdict === "GENUINE"
                      ? "shield-checkmark-outline"
                      : "alert-circle-outline"
                  }
                  color={v.verdict === "GENUINE" ? C.green : C.red}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[S.h3, { fontSize: 14 }]}>
                  {state.products.find((p) => p.id === v.productId)?.name ||
                    "Unregistered product"}
                </Text>
                <Text style={S.small}>
                  {new Date(v.date).toLocaleDateString()}
                </Text>
              </View>
              <Badge text={v.verdict} />
            </Pressable>
          ))
        ) : (
          <View
            style={[
              S.card,
              {
                borderStyle: "dashed",
                backgroundColor: "transparent",
                alignItems: "center",
                padding: 23,
              },
            ]}
          >
            <Icon name="checkmark-done-outline" color={C.muted} size={28} />
            <Text style={S.h3}>
              {isRetailer
                ? "Start checking your stock."
                : "Your first check starts a habit."}
            </Text>
            <Text style={[S.text, { textAlign: "center", fontSize: 12 }]}>
              {isRetailer
                ? "Verify a product from your delivery. Its result and code will appear here."
                : "Verify a product and find the result right here."}
            </Text>
          </View>
        )}
      </View>
      {state.adverts
        .filter((a) => a.active)
        .map((a) => (
          <View
            key={a.id}
            style={[
              S.card,
              { backgroundColor: "#EDE5D7", borderColor: "#EDE5D7" },
            ]}
          >
            <View style={S.between}>
              <Text style={[S.eyebrow, { color: "#806749", fontSize: 8 }]}>
                THE VERYSURE COMMUNITY
              </Text>
              <Text style={[S.small, { fontSize: 8 }]}>SPONSORED</Text>
            </View>
            {a.photo && <ReportPhoto uri={a.photo} product={a.title} />}
            <Text style={S.h2}>{a.title}</Text>
            <Text style={[S.text, { color: "#796751", fontSize: 12 }]}>
              {a.body}
            </Text>
          </View>
        ))}
      <View style={[S.row, { justifyContent: "center", gap: 7 }]}>
        <Icon name="shield-checkmark-outline" color={C.muted} size={13} />
        <Text style={[S.small, { fontSize: 9, letterSpacing: 1 }]}>
          MORE CERTAINTY. EVERY PURCHASE.
        </Text>
      </View>
    </View>
  );
}

function Shell() {
  const { ready, user, storageError, state, stats, logout, refresh } =
    useStore();
  const [screen, setScreen] = useState<Screen>("Home");
  const [result, setResult] = useState<Verification>();
  const [reportPrefill, setReportPrefill] = useState<Verification>();
  const [messageContext, setMessageContext] = useState<MessageContext>();
  const [refreshing, setRefreshing] = useState(false);
  const scroll = React.useRef<ScrollView>(null);
  React.useEffect(() => {
    setScreen("Home");
    setResult(undefined);
    setReportPrefill(undefined);
    setMessageContext(undefined);
  }, [user?.id]);
  React.useEffect(() => {
    const listener = AppState.addEventListener("change", (value) => {
      if (value === "active" && user) void refresh().catch(() => {});
    });
    return () => listener.remove();
  }, [user?.id]);
  React.useEffect(() => {
    const openWallet = ({ url }: { url: string }) => {
      if (url.startsWith("verysure://wallet") && user) {
        setScreen("Wallet");
        void refresh().catch(() => {});
      }
    };
    const listener = Linking.addEventListener("url", openWallet);
    void Linking.getInitialURL()
      .then((url) => {
        if (url) openWallet({ url });
      })
      .catch(() => {});
    return () => listener.remove();
  }, [user?.id]);
  const go = (value: Screen) => {
    if (value !== "Report") setReportPrefill(undefined);
    if (value !== "Messages") setMessageContext(undefined);
    setScreen(value);
    void refresh().catch(() => {});
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  const open = (verification: Verification) => {
    setResult(verification);
    go("Result");
  };
  if (!ready)
    return (
      <View
        style={[S.page, { alignItems: "center", justifyContent: "center" }]}
      >
        <ActivityIndicator color={C.red} />
      </View>
    );
  if (!user) return <Auth />;
  if (!["consumer", "retailer", "wholesaler"].includes(user.role))
    return (
      <View style={S.body}>
        <Brand />
        <Text style={S.h1}>Your workspace is on the web.</Text>
        <Text style={S.text}>
          Manufacturers, certifying bodies and administrators use the Verysure
          web dashboard. The mobile app is for consumers, retailers and
          wholesalers.
        </Text>
        <Button
          title="Sign out"
          onPress={() => {
            void logout();
          }}
        />
      </View>
    );
  const business = user.role !== "consumer";
  const labels: Partial<Record<Screen, string>> = business
    ? {
        History: "Stock checks",
        Verify: "Verify stock",
        Report: "Report suspicious stock",
        Messages: "Manufacturer messages",
        Profile: "Business profile",
        Result: "Stock verification result",
      }
    : {};
  const title = (name: Screen) =>
    labels[name] || (name === "Result" ? "Verification result" : name);
  const nav: { label: Screen; icon: string }[] = [
    { label: "Home", icon: "grid-outline" },
    { label: "History", icon: "time-outline" },
    { label: "Verify", icon: "qr-code-outline" },
    { label: "Wallet", icon: "wallet-outline" },
    { label: "More", icon: "ellipsis-horizontal" },
  ];
  const unread =
    stats?.unreadNotifications ??
    state.notifications.filter((item) => item.userId === user.id && !item.read)
      .length;
  return (
    <View style={{ flex: 1 }}>
      <View
        style={[
          S.between,
          { padding: 20, borderBottomWidth: 1, borderColor: C.line },
        ]}
      >
        {nav.some((item) => item.label === screen) ? (
          <Brand />
        ) : (
          <Pressable
            accessibilityLabel="Back to home"
            onPress={() => go("Home")}
            style={S.row}
          >
            <Icon name="arrow-back" />
            <Text style={S.h3}>{title(screen)}</Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Notifications, ${unread} unread`}
          onPress={() => go("Alerts")}
          style={S.iconBox}
        >
          <Icon name="notifications-outline" />
          {unread > 0 && (
            <View
              style={{
                position: "absolute",
                top: 7,
                right: 8,
                width: 7,
                height: 7,
                borderRadius: 4,
                backgroundColor: C.red,
              }}
            />
          )}
        </Pressable>
      </View>
      {!!storageError && (
        <Text style={[S.small, { color: C.red, padding: 10 }]}>
          {storageError}
        </Text>
      )}
      <ScrollView
        key={user.id}
        ref={scroll}
        contentContainerStyle={S.body}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={C.red}
            onRefresh={async () => {
              setRefreshing(true);
              try {
                await refresh();
              } catch {
              } finally {
                setRefreshing(false);
              }
            }}
          />
        }
      >
        {screen === "Home" && <Home go={go} open={open} />}
        {screen === "Verify" && <Scanner onResult={open} />}
        {screen === "Result" && result && (
          <Result
            verification={result}
            onAgain={() => go("Verify")}
            onReport={() => {
              setReportPrefill(result);
              go("Report");
            }}
            onContact={(
              manufacturerId,
              manufacturerName,
              productName,
              code,
            ) => {
              setMessageContext({
                manufacturerId,
                manufacturerName,
                subject: `Enquiry: ${productName}`.slice(0, 200),
                body: `Product: ${productName}\nQR code: ${code}\n\n`,
              });
              go("Messages");
            }}
          />
        )}
        {screen === "History" && <History onOpen={open} />}
        {screen === "Wallet" && <Wallet />}
        {screen === "Report" && <Reports prefill={reportPrefill} />}
        {screen === "Messages" && <Messages context={messageContext} />}
        {screen === "Alerts" && <Alerts />}
        {screen === "Profile" && <Profile />}
        {screen === "More" && (
          <View style={{ gap: 20 }}>
            <Text style={S.h1}>Your Verysure.</Text>
            <Text style={S.text}>
              {user.role === "wholesaler"
                ? "Wholesaler / Distributor"
                : business
                  ? "Retailer"
                  : "Consumer"}{" "}
              account
            </Text>
            <View style={S.card}>
              {(
                [
                  {
                    label: business ? "Business profile" : "My profile",
                    screen: "Profile",
                    icon: "person-outline",
                  },
                  {
                    label: business
                      ? "Report suspicious stock"
                      : "Report a product",
                    screen: "Report",
                    icon: "flag-outline",
                  },
                  {
                    label: "Contact a manufacturer",
                    screen: "Messages",
                    icon: "chatbubbles-outline",
                  },
                  {
                    label: "Notifications",
                    screen: "Alerts",
                    icon: "notifications-outline",
                  },
                  {
                    label: business
                      ? "Stock verification history"
                      : "Verification history",
                    screen: "History",
                    icon: "time-outline",
                  },
                ] as const
              ).map((item) => (
                <Pressable
                  key={item.screen}
                  style={[S.row, { paddingVertical: 12 }]}
                  onPress={() => {
                    if (item.screen === "Report") setReportPrefill(undefined);
                    go(item.screen);
                  }}
                >
                  <Icon name={item.icon} />
                  <Text style={[S.h3, { flex: 1 }]}>{item.label}</Text>
                  <Icon name="chevron-forward" size={16} />
                </Pressable>
              ))}
            </View>
            <Button
              secondary
              title="Refresh server data"
              onPress={() => {
                void refresh().catch(() => {});
              }}
            />
            <Button
              secondary
              title="Sign out"
              onPress={() => {
                void logout();
              }}
            />
          </View>
        )}
      </ScrollView>
      <View
        style={{
          flexDirection: "row",
          borderTopWidth: 1,
          borderColor: C.line,
          backgroundColor: C.cream,
          paddingVertical: 10,
        }}
      >
        {nav.map((item, index) => (
          <Pressable
            key={item.label}
            accessibilityRole="tab"
            accessibilityLabel={title(item.label)}
            accessibilityState={{ selected: screen === item.label }}
            onPress={() => go(item.label)}
            style={{
              flex: 1,
              alignItems: "center",
              gap: 5,
              minHeight: 52,
              justifyContent: "center",
            }}
          >
            <View
              style={
                index === 2
                  ? {
                      backgroundColor: C.red,
                      padding: 11,
                      borderRadius: 15,
                      marginTop: -20,
                      borderWidth: 4,
                      borderColor: C.cream,
                    }
                  : {}
              }
            >
              <Icon
                name={item.icon}
                color={
                  index === 2
                    ? "white"
                    : screen === item.label
                      ? C.red
                      : C.muted
                }
              />
            </View>
            <Text
              style={[
                S.small,
                { fontSize: 9, color: screen === item.label ? C.red : C.muted },
              ]}
            >
              {title(item.label)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export default function App() {
  const [loaded, fontError] = useFonts({
    SpaceGrotesk_400Regular,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
  });
  if (!loaded && !fontError)
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: C.cream,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <ActivityIndicator color={C.red} />
      </View>
    );
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <View
        style={{ flex: 1, backgroundColor: "#EDE7DC", alignItems: "center" }}
      >
        <SafeAreaView
          style={{
            flex: 1,
            width: "100%",
            maxWidth: 520,
            backgroundColor: C.cream,
          }}
          edges={["top", "bottom"]}
        >
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <StoreProvider>
              <Shell />
            </StoreProvider>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </View>
    </SafeAreaProvider>
  );
}
