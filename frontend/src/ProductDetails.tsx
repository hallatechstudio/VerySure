import React from "react";
import { Text, View } from "react-native";
import type { Product } from "./domain";
import { S } from "./theme";
import { ReportPhoto } from "./ReportPhoto";
export function ProductDetails({ product }: { product: Product }) {
  return (
    <View style={{ gap: 12 }}>
      {!!product.description && (
        <Text style={S.text}>{product.description}</Text>
      )}
      <Text style={S.small}>
        Pack:{" "}
        {product.sizeValue && product.sizeUnit
          ? `${product.sizeValue} ${product.sizeUnit}`
          : product.unit}
      </Text>
      {!!product.country && (
        <Text style={S.small}>Country of manufacture: {product.country}</Text>
      )}
      {!!product.ingredients?.length && (
        <View style={{ gap: 6 }}>
          <Text style={S.h3}>Declared ingredients</Text>
          {product.ingredients.map((item, index) => (
            <Text key={index} style={S.text}>
              {item.name} · {item.quantity} {item.unit}
            </Text>
          ))}
        </View>
      )}
      {!!product.allergens && (
        <Text style={S.text}>Declared allergens: {product.allergens}</Text>
      )}
      {!!product.specialChemicals && (
        <Text style={S.text}>
          Declared special chemicals: {product.specialChemicals}
        </Text>
      )}
      {!!(product.allergens || product.specialChemicals) && (
        <Text style={S.small}>
          Manufacturer-supplied information. Consumers and retailers can check
          their ingredients of concern using Ingredients or Allergies on the product verification screen.
        </Text>
      )}
      {product.referencePhotos?.map((uri, index) => (
        <ReportPhoto
          key={`${index}-${uri}`}
          uri={uri}
          product={`${product.name} reference ${index + 1}`}
        />
      ))}
    </View>
  );
}
