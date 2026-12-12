import React, { useRef, useState } from "react";
import { View, Text, Pressable } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { uid, Verification, money } from "./domain";
import { useStore } from "./store";
import { Badge, Button, C, Field, Icon, S } from "./theme";
import { bestEffortLocation } from "./device";
import { NetworkError } from "./api";
import { ProductDetails } from "./ProductDetails";
export function Scanner({ onResult }: { onResult: (v: Verification) => void }) {
  const { user, request } = useStore();
  const isRetailer = ["retailer", "wholesaler"].includes(user!.role);
  const [permission, requestPermission] = useCameraPermissions();
  const [camera, setCamera] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [torch, setTorch] = useState(false);
  const [error, setError] = useState("");
  const [detectedType, setDetectedType] = useState("");
  const captureLock = useRef(false);
  const lock = useRef(false);
  const scanKey = useRef(uid());
  const attemptedCode = useRef("");
  const verify = async (value: string) => {
    if (lock.current) return;
    value = value.trim();
    if (!value) {
      setError("Scan a QR code or enter its value first.");
      return;
    }
    if (value.length > 2048) {
      setError(
        "This QR code was read, but its content exceeds the 2,048-character limit for a product verification code.",
      );
      return;
    }
    if (attemptedCode.current !== value) {
      scanKey.current = uid();
      attemptedCode.current = value;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const location = user!.locationEnabled
        ? await bestEffortLocation()
        : undefined;
      const result = await request<Verification>("/api/verify", "POST", {
        code: value,
        location,
        idempotencyKey: scanKey.current,
      });
      setCamera(false);
      onResult(result!);
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof NetworkError && e.status > 0 && e.status < 500)
        scanKey.current = uid();
      lock.current = false;
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 22 }}>
      <View style={{ gap: 8 }}>
        <Text style={S.eyebrow}>
          {isRetailer
            ? "VERIFY BEFORE YOU ACCEPT STOCK"
            : "KNOW WHAT YOU’RE BUYING"}
        </Text>
        <Text style={S.h1}>
          {isRetailer
            ? "Check stock.\nProtect customers."
            : "A scan away\nfrom certainty."}
        </Text>
        <Text style={S.text}>
          {isRetailer
            ? "Scan a product QR code from your stock, review the detected value, then verify it for free. Codes outside Verysure’s database return Unknown."
            : "Scan a product QR code, review its value, then tap Verify. Unregistered codes return Unknown, which does not mean the product is fake."}
        </Text>
      </View>
      <View
        style={{
          height: 290,
          borderRadius: 24,
          overflow: "hidden",
          backgroundColor: C.ink,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        {camera && permission?.granted ? (
          <CameraView
            style={{ position: "absolute", inset: 0 }}
            facing="back"
            enableTorch={torch}
            barcodeScannerSettings={{
              barcodeTypes: ["qr"],
            }}
            onBarcodeScanned={
              busy
                ? undefined
                : ({ data, type }) => {
                    if (captureLock.current || !data.trim()) return;
                    captureLock.current = true;
                    setCode(data.trim());
                    setDetectedType(type);
                    setError("");
                    setTorch(false);
                    setCamera(false);
                  }
            }
            onMountError={() => {
              setCamera(false);
              setTorch(false);
              setError(
                "The camera could not start. Check camera access in device settings, or enter the QR value below.",
              );
            }}
          />
        ) : (
          <>
            <View
              style={{
                flexDirection: "row",
                gap: 4,
                opacity: 0.18,
                position: "absolute",
              }}
            >
              {Array.from({ length: 36 }, (_, i) => (
                <View
                  key={i}
                  style={{
                    height: 130 + (i % 3) * 8,
                    width: i % 4 === 0 ? 5 : 2,
                    backgroundColor: "white",
                  }}
                />
              ))}
            </View>
            <View
              style={{
                width: 206,
                height: 150,
                borderWidth: 2,
                borderColor: "#DD6F5E",
                borderRadius: 18,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="scan-outline" size={45} color="white" />
            </View>
            <Text style={[S.small, { color: "#D6C2B5", marginTop: 20 }]}>
              QR PRODUCT VERIFICATION
            </Text>
          </>
        )}
        {camera && (
          <Pressable
            accessibilityLabel="Toggle flashlight"
            onPress={() => setTorch((t) => !t)}
            style={{
              position: "absolute",
              right: 16,
              bottom: 16,
              backgroundColor: "#FFFFFFDD",
              padding: 12,
              borderRadius: 40,
            }}
          >
            <Icon name={torch ? "flash" : "flash-outline"} />
          </Pressable>
        )}
      </View>
      <Button
        secondary
        title={camera ? "Close camera" : "Open camera scanner"}
        icon="camera-outline"
        disabled={busy}
        onPress={async () => {
          if (camera) {
            setTorch(false);
            return setCamera(false);
          }
          try {
            const p = permission?.granted
              ? permission
              : await requestPermission();
            if (p.granted) {
              captureLock.current = false;
              setError("");
              setCamera(true);
            } else
              setError(
                "Camera access is unavailable. Enter the code manually, or enable camera access in device settings.",
              );
          } catch {
            setError("The camera is unavailable here. Enter your code below.");
          }
        }}
      />
      {!!detectedType && (
        <View style={[S.card, { backgroundColor: C.mint }]}>
          <View style={S.row}>
            <Icon name="checkmark-circle-outline" color={C.green} />
            <Text style={[S.h3, { color: C.green }]}>
              QR code read successfully
            </Text>
          </View>
          <Text style={S.small}>
            Format: {detectedType.toUpperCase()}. Review the code below, then
            verify it against Verysure’s database.
          </Text>
        </View>
      )}
      <View style={[S.between, { gap: 14 }]}>
        <View style={[S.divider, { flex: 1 }]} />
        <Text style={S.small}>OR ENTER CODE MANUALLY</Text>
        <View style={[S.divider, { flex: 1 }]} />
      </View>
      <Field
        label="Product code"
        placeholder="e.g. VS-EMZR-2026-0001"
        autoCapitalize="none"
        value={code}
        onChangeText={(value) => {
          setCode(value);
          setDetectedType("");
          setError("");
        }}
        onSubmitEditing={() => verify(code)}
      />
      <Button
        title={isRetailer ? "Verify stock" : "Verify product"}
        icon="arrow-forward"
        onPress={() => verify(code)}
        busy={busy}
        disabled={!code.trim()}
      />
      {!!error && (
        <Text accessibilityRole="alert" style={[S.text, { color: C.red }]}>
          {error}
        </Text>
      )}
      <View
        style={[S.card, { backgroundColor: C.mint, borderColor: "#D6E5D8" }]}
      >
        <View style={S.row}>
          <Icon name="gift-outline" color={C.green} />
          <Text style={[S.h3, { color: C.green }]}>
            Unlimited free QR scans
          </Text>
        </View>
        <Text style={S.small}>
          Verification is free for consumers, retailers and wholesalers. No
          wallet balance is needed.
        </Text>
      </View>
    </View>
  );
}
export function Result({
  verification: v,
  onAgain,
  onReport,
  onContact,
  onServices,
}: {
  verification: Verification;
  onAgain: () => void;
  onReport: () => void;
  onServices?: () => void;
  onContact: (
    manufacturerId: string,
    manufacturerName: string,
    productName: string,
    code: string,
  ) => void;
}) {
  const { state, user } = useStore();
  const isRetailer = ["retailer", "wholesaler"].includes(user!.role);
  const product =
    v.details?.product ?? state.products.find((p) => p.id === v.productId);
  const batch =
    v.details?.batch ?? state.batches.find((b) => b.id === v.batchId);
  const manufacturer =
    v.details?.manufacturer ??
    state.manufacturers.find((m) => m.id === product?.manufacturerId);
  const color =
    v.verdict === "GENUINE" ? C.green : v.verdict === "FAKE" ? C.red : C.amber;
  return (
    <View style={{ gap: 22 }}>
      <View style={{ alignItems: "center", paddingVertical: 20, gap: 16 }}>
        <View
          style={{
            width: 90,
            height: 90,
            borderRadius: 45,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: v.verdict === "GENUINE" ? C.mint : C.rose,
          }}
        >
          <Icon
            name={v.verdict === "GENUINE" ? "shield-checkmark" : "alert-circle"}
            color={color}
            size={50}
          />
        </View>
        <Badge text={v.verdict} />
        <Text style={[S.h1, { textAlign: "center" }]}>
          {v.verdict === "GENUINE"
            ? "That’s peace of mind."
            : v.verdict === "FAKE"
              ? "Something isn’t right."
              : "We can’t confirm this."}
        </Text>
        <Text style={[S.text, { textAlign: "center" }]}>{v.reason}</Text>
        <Text style={S.small}>VERYSURE DATABASE RESULT</Text>
      </View>
      <View style={S.card}>
        <Text style={S.h2}>{product?.name || "Unregistered product"}</Text>
        {product && <ProductDetails product={product} />}
        {[
          ["Manufacturer", manufacturer?.name],
          ["Code", v.code],
          ["Batch number", batch?.number],
          ["Manufactured", batch?.manufactured],
          ["Expiry date", batch?.expires],
          ["Regulatory number", product?.regulatory],
          ["Approval number", manufacturer?.approval],
          [
            "Verification fee",
            v.chargedKobo ? money(v.chargedKobo) : "Free verification",
          ],
        ]
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <View key={label} style={[S.between, { alignItems: "flex-start" }]}>
              <Text style={[S.small, { flex: 1 }]}>{label}</Text>
              <Text
                selectable
                style={[
                  S.small,
                  { color: C.ink, flex: 1.6, textAlign: "right" },
                ]}
              >
                {value}
              </Text>
            </View>
          ))}
      </View>
      {batch && new Date(batch.expires).getTime() + 86400000 <= Date.now() && (
        <Text style={[S.text, { color: C.red }]}>
          This product is past its expiry date. Do not use it.
        </Text>
      )}
      {v.verdict === "GENUINE" && (
        <Text style={S.small}>
          This QR matches a registered record. Check the physical packaging,
          seal and product condition before buying or using it.
        </Text>
      )}
      {product &&
        onServices &&
        ["consumer", "retailer"].includes(user!.role) && (
          <Button
            secondary
            title="Check allergens and ingredients"
            icon="leaf-outline"
            onPress={onServices}
          />
        )}
      {manufacturer?.status === "approved" && (
        <Button
          secondary
          title="Contact manufacturer"
          icon="chatbubbles-outline"
          onPress={() =>
            onContact(
              manufacturer.id,
              manufacturer.name,
              product?.name || "Product",
              v.code,
            )
          }
        />
      )}
      {
        <Button
          secondary
          title={isRetailer ? "Report suspicious stock" : "Report this product"}
          onPress={onReport}
          icon="flag-outline"
        />
      }
      <Button
        title={
          isRetailer ? "Check another stock item" : "Verify another product"
        }
        secondary={v.verdict !== "GENUINE"}
        onPress={onAgain}
        icon="scan-outline"
      />
    </View>
  );
}
