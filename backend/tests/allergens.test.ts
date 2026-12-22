import { test } from "node:test";
import assert from "node:assert/strict";
import { matchAllergens, normalizeAllergies } from "../src/allergens.js";
test("saved allergy matching highlights ingredient names without matching metadata or word fragments", () => {
  const result = matchAllergens(
    [
      { name: "Coconut cream", quantity: "10", unit: "ml" },
      { name: "Sugar", quantity: "2", unit: "g" },
    ],
    "Coconut",
    "",
    ["coconut", "nut", "ml"],
  );
  assert.deepEqual(result.matches, ["coconut"]);
  assert.deepEqual(result.ingredientMatches, [
    { index: 0, allergens: ["coconut"] },
  ]);
  assert.deepEqual(normalizeAllergies([" Coconut ", "coconut", "Milk"]), [
    "coconut",
    "milk",
  ]);
});
test("declared allergen mentions and existing ingredient aliases are retained", () => {
  const result = matchAllergens(
    [{ name: "Whey powder" }],
    "May contain peanuts",
    "",
    ["milk", "peanuts", "coconut"],
  );
  assert.deepEqual(result.matches, ["milk", "peanuts"]);
  assert.deepEqual(result.ingredientMatches, [
    { index: 0, allergens: ["milk"] },
  ]);
  assert.deepEqual(matchAllergens([], "", "", ["coconut"]).matches, []);
});
