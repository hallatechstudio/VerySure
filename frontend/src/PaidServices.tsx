import React, { useEffect, useState } from "react";
import {
  AppState,
  Linking,
  Modal,
  Platform,
  ScrollView,
  Pressable,
  Text,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { api, NetworkError } from "./api";
import { Button, C, Field, Icon, S } from "./theme";
import { uid } from "./domain";

type Trial = { limit: number; used: number; remaining: number };
type Catalog = {
  trial?: Trial;
  subscription: { available: boolean };
  membership: { active: boolean; expiresAt?: string };
  pending?: { id: string; checkoutUrl: string };
};
type Service = "allergens" | "ingredients";
const serviceNames: Record<Service, string> = {
  allergens: "Allergen checks",
  ingredients: "Ingredient checks",
};
type Check = {
  checkedAt?: string;
  trial?: Trial;
  membership?: Catalog["membership"];
  product: string;
  ingredients: unknown[];
  allergens: string;
  specialChemicals: string;
  matches: string[];
  notice: string;
};
export function PaidServices({
  initialCode,
  initialService,
  subscriptionOnly = false,
  onDismiss,
  onAccessRestored,
}: {
  initialCode: string;
  initialService: Service;
  subscriptionOnly?: boolean;
  onDismiss?: () => void;
  onAccessRestored?: () => void;
}) {
  const [catalog, setCatalog] = useState<Catalog>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [key, setKey] = useState(uid);
  const [checkKey, setCheckKey] = useState(uid);
  const selected = initialService;
  const [showPrompt, setShowPrompt] = useState(subscriptionOnly);
  const code = initialCode;
  const [concerns, setConcerns] = useState("");
  const [result, setResult] = useState<Check>();
  const [linkMessage, setLinkMessage] = useState("");
  const hasAccess =
    !!catalog?.membership.active || (catalog?.trial?.remaining || 0) > 0;
  async function load() {
    let latest = await api<Catalog>("/api/services/catalog");
    setCatalog(latest);
    if (latest.pending) {
      try {
        const checked = await api<{ status: string }>(
          `/api/services/orders/${latest.pending.id}/verify`,
          "POST",
        );
        if (checked.status === "settled") {
          latest = await api<Catalog>("/api/services/catalog");
          setCatalog(latest);
          setKey(uid());
          setMessage(
            "Your subscription is active. You can now continue checking this product.",
          );
        } else if (
          ["failed", "abandoned", "reversed"].includes(checked.status)
        ) {
          latest = { ...latest, pending: undefined };
          setCatalog(latest);
          setKey(uid());
        }
      } catch (e) {
        // A provider outage must not hide an already-active membership.
        setError((e as Error).message);
      }
    }
    if (latest.membership.active) {
      setShowPrompt(false);
      if (subscriptionOnly) onAccessRestored?.();
    }
  }
  async function getCheckoutLink() {
    if (!catalog?.subscription.available)
      throw new Error(
        "Subscriptions are temporarily unavailable. Please try again later.",
      );
    if (catalog.pending?.checkoutUrl) return catalog.pending.checkoutUrl;
    const payment = await api<{ id: string; checkoutUrl?: string }>(
      "/api/services/checkout",
      "POST",
      { idempotencyKey: key },
    );
    if (!payment.checkoutUrl) {
      setKey(uid());
      throw new Error("The checkout link is unavailable. Please try again.");
    }
    const url = new URL(payment.checkoutUrl);
    if (url.protocol !== "https:")
      throw new Error("A secure checkout link could not be created.");
    setCatalog((current) =>
      current
        ? {
            ...current,
            pending: { id: payment.id, checkoutUrl: payment.checkoutUrl! },
          }
        : current,
    );
    setLinkMessage("");
    return payment.checkoutUrl;
  }
  async function copyCheckoutLink() {
    const checkoutUrl = await getCheckoutLink();
    if (Platform.OS === "web" && !navigator.clipboard?.writeText) {
      throw new Error(
        "Copy is unavailable in this browser. Use Continue in browser instead.",
      );
    }
    const copied = await Clipboard.setStringAsync(checkoutUrl);
    if (!copied)
      throw new Error("The link could not be copied. Please try again.");
    setLinkMessage("Link copied. You can open it on your laptop.");
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void run(load);
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void run(load);
    });
    return () => listener.remove();
  }, []);
  useEffect(() => {
    if (!showPrompt || !catalog?.pending || busy) return;
    const timer = setInterval(() => {
      void run(load);
    }, 15000);
    return () => clearInterval(timer);
  }, [showPrompt, catalog?.pending?.id, busy]);
  return (
    <View style={{ gap: 20 }}>
      {!subscriptionOnly && (
        <>
          <Text style={S.eyebrow}>MANUFACTURER DECLARATION</Text>
          <Text style={[S.h1, { fontSize: 28 }]}>{serviceNames[selected]}</Text>
          <Text style={S.text}>
            Check the scanned product's declared information against the
            ingredients or allergens that matter to you.
          </Text>
          {!!error && !showPrompt && (
            <Text accessibilityRole="alert" style={{ color: C.red }}>
              {error}
            </Text>
          )}
          {!!message && <Text style={S.text}>{message}</Text>}
          {!catalog && (
            <Button
              title="Try again"
              busy={busy}
              onPress={() => run(load)}
              secondary
            />
          )}
          {catalog && (
            <View style={[S.card, { gap: 16 }]}>
              <Text style={S.small}>
                This check uses the product you just scanned.
              </Text>
              <Field
                label={
                  selected === "allergens"
                    ? "Your allergens (separate with commas)"
                    : "Ingredients or substances (separate with commas)"
                }
                value={concerns}
                onChangeText={(value) => {
                  setConcerns(value);
                  setCheckKey(uid());
                }}
                placeholder={
                  selected === "allergens"
                    ? "milk, peanuts, soy"
                    : "sugar, sodium bicarbonate"
                }
              />
              <Button
                title="Check this product"
                busy={busy}
                onPress={() =>
                  run(async () => {
                    if (!hasAccess) {
                      setShowPrompt(true);
                      return;
                    }
                    setResult(undefined);
                    try {
                      const checked = await api<Check>(
                        "/api/services/check",
                        "POST",
                        {
                          code,
                          concerns: concerns
                            .split(",")
                            .map((value) => value.trim())
                            .filter(Boolean),
                          idempotencyKey: checkKey,
                        },
                      );
                      setResult(checked);
                      setCheckKey(uid());
                      setCatalog((current) =>
                        current
                          ? {
                              ...current,
                              trial: checked.trial || current.trial,
                              membership:
                                checked.membership || current.membership,
                            }
                          : current,
                      );
                    } catch (failure) {
                      if (
                        failure instanceof NetworkError &&
                        failure.status === 403 &&
                        failure.code === "SUBSCRIPTION_REQUIRED"
                      ) {
                        await load();
                        setShowPrompt(true);
                        return;
                      }
                      throw failure;
                    }
                  })
                }
              />
              {result && (
                <>
                  <Text style={S.h2}>{result.product}</Text>
                  <Text
                    style={[
                      S.text,
                      { color: result.matches.length ? C.red : C.ink },
                    ]}
                  >
                    {result.matches.length
                      ? `Declared matches: ${result.matches.join(", ")}`
                      : "No matching terms found in the manufacturer declaration."}
                  </Text>
                  <Text style={S.text}>
                    Allergens: {result.allergens || "Not declared"}
                  </Text>
                  <Text style={S.text}>
                    Special substances:{" "}
                    {result.specialChemicals || "Not declared"}
                  </Text>
                  {result.ingredients.map((item, index) => (
                    <Text key={index} style={S.small}>
                      {typeof item === "object" && item
                        ? Object.values(item).join(" · ")
                        : String(item)}
                    </Text>
                  ))}
                  <Text style={S.small}>{result.notice}</Text>
                  {result.checkedAt && (
                    <Text style={S.small}>
                      Checked {new Date(result.checkedAt).toLocaleString()}
                    </Text>
                  )}
                </>
              )}
            </View>
          )}
        </>
      )}
      <Modal
        visible={showPrompt}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!busy) {
            setShowPrompt(false);
            onDismiss?.();
          }
        }}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(28,14,8,0.45)",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <Pressable
            accessibilityLabel="Dismiss subscription prompt"
            onPress={() => {
              if (!busy) {
                setShowPrompt(false);
                onDismiss?.();
              }
            }}
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
            }}
          />
          <View
            accessibilityViewIsModal
            style={[
              S.card,
              {
                backgroundColor: C.cream,
                width: "100%",
                maxWidth: 440,
                alignSelf: "center",
                maxHeight: "85%",
              },
            ]}
          >
            <ScrollView
              contentContainerStyle={{ gap: 16 }}
              keyboardShouldPersistTaps="handled"
            >
              <Icon name="lock-closed-outline" size={28} color={C.red} />
              <Text style={S.h2}>
                Unlock{" "}
                {selected ? serviceNames[selected].toLowerCase() : "this check"}
                .
              </Text>
              <Text style={S.text}>
                A Verysure Plus subscription is required to continue these
                checks. Open your browser to review the price and subscribe
                securely, then return to this product.
              </Text>
              {!!error && (
                <Text accessibilityRole="alert" style={{ color: C.red }}>
                  {error}
                </Text>
              )}
              {!catalog?.subscription.available && (
                <Text style={S.small}>
                  Subscriptions are temporarily unavailable. Please try again
                  later.
                </Text>
              )}
              <Button
                title="Continue in browser"
                busy={busy}
                disabled={!catalog?.subscription.available}
                onPress={() =>
                  run(async () => {
                    const checkoutUrl = await getCheckoutLink();
                    await Linking.openURL(checkoutUrl);
                    await load();
                  })
                }
              />
              <Button
                title="Copy link"
                secondary
                icon="copy-outline"
                busy={busy}
                disabled={!catalog?.subscription.available}
                onPress={() => run(copyCheckoutLink)}
              />
              {!!linkMessage && (
                <Text accessibilityLiveRegion="polite" style={S.small}>
                  {linkMessage}
                </Text>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}
