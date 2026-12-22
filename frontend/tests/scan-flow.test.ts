import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { runInNewContext } from "node:vm";
import { createRequire } from "node:module";
import React from "react";
import ts from "typescript";
import * as domain from "../src/domain";
const { renderToStaticMarkup } = createRequire(import.meta.url)(
  "react-dom/server",
);
function allergyModule() {
  const exports: Record<string, any> = {};
  const native =
    (tag: string) =>
    ({ children }: any) =>
      React.createElement(tag, null, children);
  runInNewContext(
    ts.transpileModule(
      readFileSync(
        new URL("../src/ProductAllergies.tsx", import.meta.url),
        "utf8",
      ),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.React,
          esModuleInterop: true,
        },
      },
    ).outputText,
    {
      exports,
      require(name: string) {
        if (name === "react") return React;
        if (name === "react-native")
          return { View: native("div"), Text: native("span") };
        if (name === "./api")
          return {
            api: async () => ({ allergies: [] }),
            NetworkError: class extends Error {},
          };
        if (name === "./AllergyPreferences")
          return { AllergyPreferences: () => null };
        if (name === "./PaidServices") return { PaidServices: () => null };
        if (name === "./theme")
          return {
            S: {},
            C: {},
            Icon: () => null,
            Button: ({ title }: any) =>
              React.createElement("button", null, title),
          };
        throw new Error(`Unexpected allergy import ${name}`);
      },
    },
  );
  return exports;
}
function productResult(verdict = "GENUINE") {
  const exports: Record<string, any> = {};
  const product = {
    id: "product-one",
    manufacturerId: "maker-one",
    name: "Packaged water",
    unit: "50 cl",
    description: "Bottled drinking water",
    regulatory: "A4-0123",
    referencePhotos: ["https://example.invalid/reference.jpg"],
    ingredients: [{ name: "water", quantity: "50", unit: "cl" }],
    allergens: "none declared",
  };
  const maker = {
    id: "maker-one",
    name: "Water company",
    agency: "NAFDAC",
    status: "approved",
  };
  const batch = {
    id: "batch-one",
    productId: product.id,
    number: "BATCH-1",
    agency: "NAFDAC",
    expires: "2029-01-01",
    manufactured: "2026-01-01",
  };
  const native =
    (tag: string) =>
    ({ children }: any) =>
      React.createElement(tag, null, children);
  runInNewContext(
    ts.transpileModule(
      readFileSync(new URL("../src/Scanner.tsx", import.meta.url), "utf8"),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.React,
          esModuleInterop: true,
        },
      },
    ).outputText,
    {
      exports,
      require(name: string) {
        if (name === "react") return React;
        if (name === "react-native")
          return {
            View: native("div"),
            Text: native("span"),
            Pressable: native("button"),
            ScrollView: native("div"),
            Modal: ({ visible, children }: any) => (visible ? children : null),
          };
        if (name === "react-native-safe-area-context")
          return { SafeAreaView: native("div") };
        if (name === "expo-camera")
          return {
            CameraView: () => null,
            useCameraPermissions: () => [
              { granted: true },
              async () => ({ granted: true }),
            ],
          };
        if (name === "./domain") return domain;
        if (name === "./store")
          return {
            useStore: () => ({
              user: { id: "buyer", role: "consumer" },
              state: {
                products: [product],
                manufacturers: [maker],
                batches: [batch],
              },
            }),
          };
        if (name === "./theme")
          return {
            S: {},
            C: {},
            Icon: () => null,
            Badge: ({ text }: any) => React.createElement("span", null, text),
            Button: ({ title, disabled }: any) =>
              React.createElement("button", { disabled }, title),
            Field: () => null,
          };
        if (name === "./ProductAllergies") return allergyModule();
        if (name === "./ReportPhoto")
          return {
            ReportPhoto: ({ uri, product }: any) =>
              React.createElement("img", { src: uri, alt: product }),
          };
        if (name === "./api") return { NetworkError: class extends Error {} };
        if (name === "./device")
          return { bestEffortLocation: async () => undefined };
        throw Error(`Unexpected import ${name}`);
      },
    },
  );
  return renderToStaticMarkup(
    React.createElement(exports.Result, {
      verification: {
        id: "check",
        code: "PRINTED-ITEM-01",
        verdict,
        reason: "Matched product record",
        details: { product, manufacturer: maker, batch },
      },
      onAgain: () => {},
      onReport: () => {},
      onContact: () => {},
    }),
  );
}
test("scan result presents identity, reference photo and direct product actions without a services menu or allowance counter", () => {
  const html = productResult();
  for (const text of [
    "Packaged water",
    "Genuine product",
    "Declared ingredients",
    "water · 50 cl",
    "Manufacturer verified by Verysure",
    "Add my allergies",
    "Pictures",
    "A4-0123",
  ])
    assert.ok(html.includes(text), text);
  assert.ok(html.includes("reference.jpg"));
  assert.ok(!/free checks|three free|services/i.test(html));
  assert.ok(!/<button[^>]*>Ingredients<\/button>/.test(html));
});
test("unverified products retain pictures and reporting but cannot run ingredient or allergy checks", () => {
  const html = productResult("UNKNOWN");
  assert.ok(!/<button[^>]*>Ingredients<\/button>/.test(html));
  assert.ok(html.includes("Personalised allergy checking is unavailable"));
  assert.ok(html.includes("Pictures"));
  assert.ok(html.includes("Unconfirmed product"));
  assert.ok(html.includes("Declared ingredients"));
  assert.ok(html.includes("Report suspicious stock"));
});

test("blocked or recalled records use unconfirmed copy without accusing the product of being fake", () => {
  const html = productResult("FAKE");
  assert.ok(html.includes("Unconfirmed product"));
  assert.ok(html.includes("Report suspicious stock"));
  assert.ok(html.includes("water · 50 cl"));
  assert.ok(!html.includes("Something isn’t right"));
});

test("declared ingredients show saved allergy matches beside the exact ingredient and never promise safety", () => {
  const component = allergyModule().AllergyDeclaration;
  const product = {
    ingredients: [
      { name: "Coconut cream", quantity: "10", unit: "ml" },
      { name: "Water", quantity: "40", unit: "ml" },
    ],
    allergens: "Coconut",
  };
  const check = {
    matches: ["coconut"],
    ingredientMatches: [{ index: 0, allergens: ["coconut"] }],
    concerns: ["coconut"],
    notice: "Read the physical label.",
  };
  const html = renderToStaticMarkup(
    React.createElement(component, { product, check }),
  );
  assert.ok(html.includes("Coconut cream · 10 ml"));
  assert.ok(html.includes("Matches your saved allergy: coconut"));
  assert.ok(
    html.indexOf("Matches your saved allergy") < html.indexOf("Water · 40 ml"),
  );
  assert.ok(html.includes("Declared allergy match: coconut"));
  assert.ok(html.includes("No match does not confirm allergy safety"));
  const noMatch = renderToStaticMarkup(
    React.createElement(component, {
      product,
      check: { ...check, matches: [], ingredientMatches: [] },
    }),
  );
  assert.ok(noMatch.includes("No matching allergy terms found"));
  assert.ok(!noMatch.includes("Matches your saved allergy"));
});

test("allergy highlights use the exact declaration returned by the check when product details have changed", () => {
  const component = allergyModule().AllergyDeclaration;
  const html = renderToStaticMarkup(
    React.createElement(component, {
      product: {
        ingredients: [{ name: "Old ingredient", quantity: "5", unit: "g" }],
      },
      check: {
        ingredients: [{ name: "Coconut oil", quantity: "5", unit: "g" }],
        allergens: "Coconut",
        matches: ["coconut"],
        ingredientMatches: [{ index: 0, allergens: ["coconut"] }],
        concerns: ["coconut"],
        notice: "Compare with the label.",
      },
    }),
  );
  assert.ok(html.includes("Coconut oil"));
  assert.ok(!html.includes("Old ingredient"));
  assert.ok(html.includes("Matches your saved allergy: coconut"));
});
