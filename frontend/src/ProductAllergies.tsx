import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { api, NetworkError } from "./api";
import type { Product, Verification } from "./domain";
import { AllergyPreferences } from "./AllergyPreferences";
import { PaidServices } from "./PaidServices";
import { Button, C, Icon, S } from "./theme";

export type AllergyCheck = {
  ingredients?: Product["ingredients"];
  allergens?: string;
  matches: string[];
  ingredientMatches: { index: number; allergens: string[] }[];
  concerns: string[];
  notice: string;
};
export function AllergyDeclaration({
  product,
  check,
  checking = false,
}: {
  product: Product;
  check?: AllergyCheck;
  checking?: boolean;
}) {
  const ingredients = check?.ingredients ?? product.ingredients;
  const declaredAllergens = check?.allergens ?? product.allergens;
  return (
    <View style={{ gap: 10, paddingVertical: 12 }}>
      <Text style={S.h3}>Declared ingredients</Text>
      {checking && (
        <Text accessibilityLiveRegion="polite" style={S.small}>
          Checking your saved allergies…
        </Text>
      )}
      {check && (
        <View
          style={{
            backgroundColor: check.matches.length ? C.rose : C.sand,
            padding: 14,
            borderRadius: 12,
            gap: 8,
          }}
        >
          <Text
            accessibilityRole={check.matches.length ? "alert" : undefined}
            style={[S.h3, { color: check.matches.length ? C.red : C.ink }]}
          >
            {check.matches.length
              ? `Declared allergy match: ${check.matches.join(", ")}`
              : "No matching allergy terms found"}
          </Text>
          <Text style={S.small}>{check.notice}</Text>
        </View>
      )}
      {ingredients?.length ? (
        ingredients.map((ingredient, index) => {
          const matched =
            check?.ingredientMatches.find((item) => item.index === index)
              ?.allergens || [];
          return (
            <View
              key={`${index}-${ingredient.name}`}
              style={{
                padding: matched.length ? 12 : 0,
                borderRadius: 10,
                backgroundColor: matched.length ? C.rose : undefined,
                gap: 5,
              }}
            >
              <Text
                style={[
                  S.text,
                  matched.length
                    ? { color: C.red, fontFamily: "SpaceGrotesk_600SemiBold" }
                    : {},
                ]}
              >
                {ingredient.name} · {ingredient.quantity} {ingredient.unit}
              </Text>
              {!!matched.length && (
                <View style={[S.row, { alignItems: "flex-start" }]}>
                  <Icon name="alert-circle" color={C.red} size={18} />
                  <Text
                    accessibilityRole="alert"
                    style={[S.small, { color: C.red, flex: 1 }]}
                  >
                    Matches your saved allergy: {matched.join(", ")}
                  </Text>
                </View>
              )}
            </View>
          );
        })
      ) : (
        <Text style={S.small}>
          The manufacturer has not supplied ingredients.
        </Text>
      )}
      {!!declaredAllergens && (
        <Text style={S.small}>Declared allergens: {declaredAllergens}</Text>
      )}
      <Text style={S.small}>
        Manufacturer-declared information. Compare it with the physical product
        label. No match does not confirm allergy safety or rule out
        cross-contact.
      </Text>
    </View>
  );
}
export function ProductAllergies({
  product,
  verification,
}: {
  product: Product;
  verification: Verification;
}) {
  const [allergies, setAllergies] = useState<string[]>();
  const [check, setCheck] = useState<AllergyCheck>();
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState(false);
  const [gated, setGated] = useState(false);
  const [showSubscription, setShowSubscription] = useState(false);
  const [retry, setRetry] = useState(0);
  const signature = JSON.stringify(allergies);
  useEffect(() => {
    let active = true;
    api<{ allergies: string[] }>("/api/allergy-preferences")
      .then((value) => {
        if (active) {
          setAllergies(value.allergies);
          setError("");
        }
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      });
    return () => {
      active = false;
    };
  }, [retry]);
  useEffect(() => {
    let active = true;
    setCheck(undefined);
    setGated(false);
    setChecking(false);
    if (!allergies?.length || verification.verdict !== "GENUINE") return;
    setChecking(true);
    setError("");
    api<AllergyCheck>("/api/services/check", "POST", {
      code: verification.code,
      useSavedAllergies: true,
      verificationId: verification.id,
    })
      .then((value) => {
        if (active) setCheck(value);
      })
      .catch((e) => {
        if (!active) return;
        if (
          e instanceof NetworkError &&
          e.status === 403 &&
          e.code === "SUBSCRIPTION_REQUIRED"
        ) {
          setGated(true);
          setShowSubscription(true);
        } else setError((e as Error).message);
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [
    signature,
    verification.id,
    verification.code,
    verification.verdict,
    retry,
  ]);
  return (
    <View style={{ gap: 12 }}>
      <AllergyDeclaration product={product} check={check} checking={checking} />
      {verification.verdict !== "GENUINE" && (
        <Text style={S.small}>
          This product’s authenticity is unconfirmed. Personalised allergy
          checking is unavailable for this record.
        </Text>
      )}
      {allergies && !allergies.length && (
        <Text style={S.small}>
          Add your allergies once to highlight matching declarations
          automatically after scans.
        </Text>
      )}
      {!!error && (
        <>
          <Text accessibilityRole="alert" style={{ color: C.red }}>
            Your saved allergies could not be checked. {error}
          </Text>
          <Button
            secondary
            title="Try allergy check again"
            onPress={() => setRetry((value) => value + 1)}
          />
        </>
      )}
      {gated && (
        <>
          <Text style={S.small}>
            A subscription is required to continue personalised allergy checks.
            Product verification remains free.
          </Text>
          <Button
            title="Continue allergy checks"
            onPress={() => setShowSubscription(true)}
          />
        </>
      )}
      <Button
        secondary
        title={
          edit
            ? "Close allergy settings"
            : allergies?.length
              ? "Edit my allergies"
              : "Add my allergies"
        }
        icon="leaf-outline"
        onPress={() => setEdit((value) => !value)}
      />
      {edit && allergies && (
        <AllergyPreferences
          initial={allergies}
          onSaved={(values) => {
            setAllergies(values);
            setEdit(false);
          }}
        />
      )}
      {showSubscription && (
        <PaidServices
          initialCode={verification.code}
          initialService="allergens"
          subscriptionOnly
          onDismiss={() => setShowSubscription(false)}
          onAccessRestored={() => {
            setShowSubscription(false);
            setRetry((value) => value + 1);
          }}
        />
      )}
    </View>
  );
}
