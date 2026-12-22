import React, { useRef, useState } from "react";
import { View, Text, Pressable, Modal, ScrollView } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { uid, Verification, money, verificationProductName } from "./domain";
import { useStore } from "./store";
import { Badge, Button, C, Field, Icon, S } from "./theme";
import { bestEffortLocation } from "./device";
import { NetworkError } from "./api";
import { ProductAllergies } from "./ProductAllergies";
import { ReportPhoto } from "./ReportPhoto";
import { SafeAreaView } from "react-native-safe-area-context";
export function Scanner({
  onResult,
  purpose = "verify",
}: {
  onResult: (v: Verification) => void;
  purpose?: "verify" | "checks";
}) {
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
    if (!value.trim()) {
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
          {purpose === "checks"
            ? "Allergen and ingredient checks."
            : isRetailer
              ? "Check stock.\nProtect customers."
              : "A scan away\nfrom certainty."}
        </Text>
        <Text style={S.text}>
          {purpose === "checks"
            ? "Scan a product QR code or barcode to see its declared ingredients and automatically check your saved allergies. You can also enter the product code below."
            : isRetailer
              ? "Scan a product QR code or barcode from your stock to verify it immediately for free. Codes we cannot verify show Unconfirmed product."
              : "Scan a product QR code or barcode to see its verification result immediately. Codes we cannot verify show Unconfirmed product. You can report a concern from the result."}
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
              barcodeTypes: [
                "qr",
                "ean13",
                "ean8",
                "upc_a",
                "upc_e",
                "code128",
                "code39",
                "datamatrix",
              ],
            }}
            onBarcodeScanned={
              busy
                ? undefined
                : ({ data, type }) => {
                    if (captureLock.current || !data.trim()) return;
                    captureLock.current = true;
                    setCode(data);
                    setDetectedType(type);
                    setError("");
                    setTorch(false);
                    setCamera(false);
                    void verify(data);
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
              QR / BARCODE VERIFICATION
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
              Code read successfully
            </Text>
          </View>
          <Text style={S.small}>
            Format: {detectedType.toUpperCase()}. The detected value is checked
            against Verysure’s database. You can retry below if needed.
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
            Unlimited free product scans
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
}: {
  verification: Verification;
  onAgain: () => void;
  onReport: () => void;
  onContact: (
    manufacturerId: string,
    manufacturerName: string,
    productName: string,
    code: string,
  ) => void;
}) {
  const { state, user } = useStore();
  const isRetailer = ["retailer", "wholesaler"].includes(user!.role);
  const [detail, setDetail] = useState<"pictures">();
  const product =
    v.details?.product ?? state.products.find((p) => p.id === v.productId);
  const batch =
    v.details?.batch ?? state.batches.find((b) => b.id === v.batchId);
  const manufacturer =
    v.details?.manufacturer ??
    state.manufacturers.find((m) => m.id === product?.manufacturerId);
  const color = v.verdict === "GENUINE" ? C.green : C.amber;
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
            name={v.verdict === "GENUINE" ? "checkmark-circle" : "alert-circle"}
            color={color}
            size={50}
          />
        </View>
        <Badge text={v.verdict} />
        <Text style={[S.h1, { textAlign: "center" }]}>
          {v.verdict === "GENUINE" ? "Genuine product" : "Unconfirmed product"}
        </Text>
        <Text style={[S.text, { textAlign: "center" }]}>{v.reason}</Text>
      </View>
      <View style={S.card}>
        <Text style={S.h2}>{verificationProductName(v, state.products)}</Text>
        {product?.referencePhotos?.[0] ? (
          <ReportPhoto
            uri={product.referencePhotos[0]}
            product={product.name}
          />
        ) : (
          <View
            style={{
              padding: 24,
              alignItems: "center",
              gap: 8,
              backgroundColor: C.sand,
              borderRadius: 14,
            }}
          >
            <Icon name="image-outline" color={C.muted} size={32} />
            <Text style={S.small}>No product picture supplied</Text>
          </View>
        )}
        {!!product?.description && (
          <Text style={S.text}>{product.description}</Text>
        )}
        {!!product && (
          <Text style={S.small}>
            Pack:{" "}
            {product.sizeValue && product.sizeUnit
              ? `${product.sizeValue} ${product.sizeUnit}`
              : product.unit}
          </Text>
        )}
        {!!product && ["consumer", "retailer"].includes(user!.role) && (
          <ProductAllergies key={v.id} product={product} verification={v} />
        )}
        {!!manufacturer && (
          <View style={S.row}>
            <Icon
              name={
                manufacturer.status === "approved"
                  ? "checkmark-circle"
                  : "time-outline"
              }
              color={manufacturer.status === "approved" ? C.green : C.amber}
              size={18}
            />
            <Text style={S.small}>
              {manufacturer.status === "approved"
                ? "Manufacturer verified by Verysure"
                : "Manufacturer verification pending"}
            </Text>
          </View>
        )}
        {[
          ["Manufacturer", manufacturer?.name],
          ["Category", product?.category],
          ["Code", v.code],
          ["Batch number", batch?.number],
          ["Manufactured", batch?.manufactured],
          ["Expiry date", batch?.expires],
          [
            `${batch?.agency || manufacturer?.agency || "NAFDAC"} number`,
            product?.regulatory,
          ],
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
          This code matches a registered record. Shared batch or carton codes do
          not identify individual items. Check the physical batch number,
          expiry, packaging, seal and product condition before buying or using
          it.
        </Text>
      )}
      {product && (
        <View style={{ gap: 12 }}>
          <Button
            secondary
            title="Pictures"
            icon="images-outline"
            onPress={() => setDetail("pictures")}
          />
          {v.verdict !== "GENUINE" && (
            <Text style={S.small}>
              Personalised allergy checks are available for active, verified
              products.
            </Text>
          )}
        </View>
      )}
      <Modal
        visible={!!detail}
        animationType="slide"
        onRequestClose={() => setDetail(undefined)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: C.cream }}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 24, gap: 20 }}
          >
            <Button
              secondary
              title="Back to product"
              icon="arrow-back"
              onPress={() => setDetail(undefined)}
            />
            <Text style={S.h2}>{product?.name}</Text>
            {detail === "pictures" && (
              <View style={{ gap: 16 }}>
                <Text style={S.small}>
                  Manufacturer reference pictures. Compare these with the
                  product in your hand.
                </Text>
                {product?.referencePhotos?.length ? (
                  product.referencePhotos.map((uri, index) => (
                    <ReportPhoto
                      key={`${index}-${uri}`}
                      uri={uri}
                      product={`${product.name} picture ${index + 1}`}
                    />
                  ))
                ) : (
                  <Text style={S.text}>
                    The manufacturer has not added product pictures yet.
                  </Text>
                )}
              </View>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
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
          secondary={v.verdict === "GENUINE"}
          title="Report suspicious stock"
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
