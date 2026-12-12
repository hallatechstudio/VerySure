import React, { useEffect, useState } from "react";
import { AppState, Linking, Modal, ScrollView, Text, View } from "react-native";
import { api } from "./api";
import { Button, C, Field, Icon, S } from "./theme";
import { uid } from "./domain";

type Catalog = {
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
  product: string;
  ingredients: unknown[];
  allergens: string;
  specialChemicals: string;
  matches: string[];
  notice: string;
};
export function PaidServices({ initialCode = "" }: { initialCode?: string }) {
  const [catalog, setCatalog] = useState<Catalog>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [key, setKey] = useState(uid);
  const [selected, setSelected] = useState<Service>();
  const [showPrompt, setShowPrompt] = useState(false);
  const [code, setCode] = useState(initialCode);
  const [concerns, setConcerns] = useState("");
  const [result, setResult] = useState<Check>();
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
            "Your subscription is active. You can now use the services below.",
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
    if (latest.membership.active) setShowPrompt(false);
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
  function openService(service: Service) {
    setSelected(service);
    setResult(undefined);
    setError("");
    setMessage("");
    setShowPrompt(!catalog?.membership.active);
  }
  return (
    <View style={{ gap: 20 }}>
      <Text style={S.eyebrow}>KNOW WHAT'S IN YOUR PRODUCT</Text>
      <Text style={S.h1}>Paid services.</Text>
      <Text style={S.text}>
        Choose a service to check a product's manufacturer-declared ingredients.
        Standard QR verification stays free.
      </Text>
      {!!error && !showPrompt && (
        <Text accessibilityRole="alert" style={{ color: C.red }}>
          {error}
        </Text>
      )}
      {!!message && <Text style={S.text}>{message}</Text>}
      {!catalog && (
        <Button
          title="Load services"
          busy={busy}
          onPress={() => run(load)}
          secondary
        />
      )}
      {catalog?.membership.active && (
        <View style={[S.card, { gap: 6, backgroundColor: C.mint }]}>
          <Text style={S.h3}>Your services are active</Text>
          <Text style={S.small}>
            Available until{" "}
            {new Date(catalog.membership.expiresAt!).toLocaleDateString()}.
          </Text>
        </View>
      )}
      {!(catalog?.membership.active && selected) && (
        <>
          <View style={[S.card, { gap: 14 }]}>
            <Icon name="leaf-outline" size={28} color={C.red} />
            <Text style={S.h2}>Allergen checks</Text>
            <Text style={S.text}>
              Look for your selected allergens, such as milk, peanuts or soy, in
              a manufacturer's product declaration.
            </Text>
            <Button
              title="Check allergens"
              disabled={!catalog || busy}
              onPress={() => openService("allergens")}
              icon="arrow-forward"
            />
          </View>
          <View style={[S.card, { gap: 14 }]}>
            <Icon name="list-outline" size={28} color={C.red} />
            <Text style={S.h2}>Ingredient checks</Text>
            <Text style={S.text}>
              Check for ingredients and special substances you want to know
              about, and view the quantities declared by the manufacturer.
            </Text>
            <Button
              title="Check ingredients"
              disabled={!catalog || busy}
              onPress={() => openService("ingredients")}
              icon="arrow-forward"
            />
          </View>
          <View style={[S.card, { gap: 10 }]}>
            <View style={S.between}>
              <Icon name="images-outline" size={28} color={C.muted} />
              <Text style={S.small}>COMING LATER</Text>
            </View>
            <Text style={S.h2}>Label comparison</Text>
            <Text style={S.text}>
              Compare packaging with the manufacturer's original reference.
              Automated photo comparison is not available yet.
            </Text>
          </View>
        </>
      )}
      {catalog?.membership.active && selected && (
        <View style={[S.card, { gap: 16 }]}>
          <Button
            title="All services"
            secondary
            icon="arrow-back"
            onPress={() => {
              setSelected(undefined);
              setResult(undefined);
            }}
          />
          <Text style={S.h2}>{serviceNames[selected]}</Text>
          <Field
            label="Product QR value"
            value={code}
            onChangeText={setCode}
            autoCapitalize="none"
          />
          <Field
            label={
              selected === "allergens"
                ? "Your allergens (separate with commas)"
                : "Ingredients or substances (separate with commas)"
            }
            value={concerns}
            onChangeText={setConcerns}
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
                setResult(undefined);
                setResult(
                  await api<Check>("/api/services/check", "POST", {
                    code: code.trim(),
                    concerns: concerns
                      .split(",")
                      .map((c) => c.trim())
                      .filter(Boolean),
                  }),
                );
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
                Special substances: {result.specialChemicals || "Not declared"}
              </Text>
              {result.ingredients.map((item, index) => (
                <Text key={index} style={S.small}>
                  {typeof item === "object" && item
                    ? Object.values(item).join(" · ")
                    : String(item)}
                </Text>
              ))}
              <Text style={S.small}>{result.notice}</Text>
            </>
          )}
        </View>
      )}
      <Modal
        visible={showPrompt}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!busy) setShowPrompt(false);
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
                {selected
                  ? serviceNames[selected].toLowerCase()
                  : "this service"}
                .
              </Text>
              <Text style={S.text}>
                A Verysure Plus subscription is required. Continue in your
                browser to review the price and subscribe securely, then return
                here to use this service.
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
                title={
                  catalog?.pending
                    ? "Continue checkout in browser"
                    : "Continue in browser"
                }
                busy={busy}
                disabled={!catalog?.subscription.available}
                onPress={() =>
                  run(async () => {
                    let checkoutUrl = catalog?.pending?.checkoutUrl;
                    if (!checkoutUrl) {
                      const payment = await api<{
                        id: string;
                        checkoutUrl?: string;
                      }>("/api/services/checkout", "POST", {
                        idempotencyKey: key,
                      });
                      checkoutUrl = payment.checkoutUrl;
                      if (!checkoutUrl) setKey(uid());
                    }
                    if (checkoutUrl) await Linking.openURL(checkoutUrl);
                    await load();
                  })
                }
              />
              {catalog?.pending && (
                <Button
                  title="I've completed checkout"
                  secondary
                  busy={busy}
                  onPress={() => run(load)}
                />
              )}
              <Button
                title="Not now"
                secondary
                disabled={busy}
                onPress={() => setShowPrompt(false)}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}
