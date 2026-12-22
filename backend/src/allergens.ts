// Text matching against manufacturer declarations, never an allergy safety assessment.
const aliases: Record<string, string[]> = {
  milk: ["milk", "whey", "casein", "lactose"],
  dairy: ["milk", "whey", "casein", "lactose"],
  gluten: ["gluten", "wheat", "barley", "rye"],
  soy: ["soy", "soya"],
  peanut: ["peanut", "peanuts", "groundnut", "groundnuts"],
  peanuts: ["peanut", "peanuts", "groundnut", "groundnuts"],
};
const words = (value: string) =>
  value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export function normalizeAllergies(values: string[]): string[] {
  return [
    ...new Set(
      values.map((value) =>
        value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " "),
      ),
    ),
  ].filter(Boolean).sort();
}
function mentions(declaration: string, allergy: string) {
  const text = ` ${words(declaration)} `;
  return (aliases[allergy.toLowerCase()] || [allergy]).some((term) => {
    const normalized = words(term);
    return !!normalized && text.includes(` ${normalized} `);
  });
}
export function matchAllergens(
  ingredients: unknown[],
  allergens: string,
  chemicals: string,
  concerns: string[],
) {
  const ingredientMatches = ingredients
    .map((ingredient, index) => {
      const name =
        ingredient && typeof ingredient === "object" && "name" in ingredient
          ? String(ingredient.name)
          : typeof ingredient === "string"
            ? ingredient
            : "";
      return {
        index,
        allergens: concerns.filter((concern) => mentions(name, concern)),
      };
    })
    .filter((item) => item.allergens.length);
  const matches = concerns.filter(
    (concern) =>
      ingredientMatches.some((item) => item.allergens.includes(concern)) ||
      mentions(allergens, concern) ||
      mentions(chemicals, concern),
  );
  return { matches, ingredientMatches };
}
