import React from "react";
import { Text, View } from "react-native";
import { C, Icon, S } from "./theme";

export function SampleProduct() {
  return (
    <View style={[S.card, { padding: 0, overflow: "hidden" }]}>
      <View style={[S.row, { backgroundColor: C.green, padding: 20 }]}>
        <Icon name="shield-checkmark" size={32} color="white" />
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[S.h3, { color: "white" }]}>Genuine product</Text>
          <Text style={[S.small, { color: "#D5E9DB" }]}>
            SAMPLE VERIFICATION RESULT
          </Text>
        </View>
      </View>
      <View style={{ padding: 22, gap: 18 }}>
        <View style={[S.row, { alignItems: "center" }]}>
          <View
            style={{
              width: 88,
              height: 132,
              backgroundColor: C.mint,
              borderRadius: 18,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <View
              style={{
                width: 21,
                height: 10,
                borderRadius: 3,
                backgroundColor: C.green,
              }}
            />
            <View
              style={{ width: 19, height: 9, backgroundColor: "#B4D4C9" }}
            />
            <View
              style={{
                width: 42,
                height: 80,
                borderRadius: 12,
                backgroundColor: "#D9E9E1",
                borderWidth: 1,
                borderColor: "#A7C8BA",
                justifyContent: "center",
                alignItems: "center",
              }}
            >
              <View
                style={{
                  backgroundColor: C.green,
                  width: "100%",
                  paddingVertical: 9,
                  alignItems: "center",
                }}
              >
                <Icon name="water" color="white" size={20} />
              </View>
            </View>
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={S.h2}>Springwell Water</Text>
            <Text style={S.text}>Purified drinking water · 75 cl</Text>
            <Text style={[S.small, { color: C.green }]}>Product registration verified</Text>
          </View>
        </View>
        {[
          ["Manufacturer", "Springwell Beverages"],
          ["Batch", "SW-2026-001"],
          ["Manufactured", "01 Nov 2026"],
          ["Expiry", "01 Nov 2027"],
          ["Verification", "Free — always"],
        ].map(([label, value]) => (
          <View key={label} style={S.between}>
            <Text style={S.small}>{label}</Text>
            <Text style={[S.small, { color: C.ink }]}>{value}</Text>
          </View>
        ))}
        <View style={S.divider} />
        <Text style={S.small}>
          An illustrative preview of what you will see after scanning. This
          sample is not a real product approval.
        </Text>
      </View>
    </View>
  );
}
