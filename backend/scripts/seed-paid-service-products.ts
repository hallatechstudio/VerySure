import "dotenv/config";
import { db } from "../src/db.js";
import { mkdir } from "node:fs/promises";
import QRCode from "qrcode";
const url = new URL(process.env.DATABASE_URL || "");
if (
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  url.pathname !== "/verysure"
)
  throw new Error(
    "Sample products can only be seeded into the local verysure database.",
  );
try {
  const manufacturer = await db.manufacturer.findFirst({
    where: { user: { email: "manufacturer.test@verysure.ng" } },
  });
  if (!manufacturer)
    throw new Error("The local manufacturer test account must exist first.");
  await mkdir(".local/paid-service-qr", { recursive: true });
  const products = [
    {
      id: "plus-test-oat-drink",
      name: "TEST · Oat and milk drink",
      sizeValue: "250",
      sizeUnit: "ml",
      allergens: "Milk, oats (gluten), soy",
      specialChemicals: "Soy lecithin",
      ingredients: [
        { name: "Water", quantity: "75%" },
        { name: "Milk powder", quantity: "10%" },
        { name: "Oats", quantity: "14%" },
        { name: "Soy lecithin", quantity: "1%" },
      ],
      code: "VS-TEST-OAT-001",
    },
    {
      id: "plus-test-peanut-biscuit",
      name: "TEST · Peanut wheat biscuits",
      sizeValue: "200",
      sizeUnit: "g",
      allergens: "Peanuts, wheat (gluten), milk",
      specialChemicals: "Sodium bicarbonate",
      ingredients: [
        { name: "Wheat flour", quantity: "60%" },
        { name: "Groundnut paste", quantity: "20%" },
        { name: "Milk", quantity: "10%" },
        { name: "Sugar", quantity: "9%" },
        { name: "Sodium bicarbonate", quantity: "1%" },
      ],
      code: "VS-TEST-BISCUIT-001",
    },
    {
      id: "plus-test-water",
      name: "TEST · Packaged water",
      sizeValue: "500",
      sizeUnit: "ml",
      allergens: "None declared",
      specialChemicals: "None declared",
      ingredients: [{ name: "Purified water", quantity: "100%" }],
      code: "VS-TEST-WATER-001",
    },
  ];
  for (const { code, ...p } of products) {
    const existing = await db.product.findUnique({ where: { id: p.id } });
    if (existing && existing.manufacturerId !== manufacturer.id)
      throw new Error(
        "A sample product ID belongs to another company; no overwrite allowed.",
      );
    await db.product.upsert({
      where: { id: p.id },
      update: { sizeValue: p.sizeValue, sizeUnit: p.sizeUnit },
      create: {
        ...p,
        manufacturerId: manufacturer.id,
        registrationStatus: "approved",
        registrationReason: "LOCAL TEST FIXTURE ONLY — not a regulatory approval",
        category: "Food and drinks",
        description:
          "Fictional local test product. Not a regulatory approval or real manufacturer declaration.",
        unit: "pack",
        regulatory: "LOCAL-TEST-ONLY",
        country: "Nigeria",
      },
    });
    const batchId = p.id + "-batch";
    await db.batch.upsert({
      where: { id: batchId },
      update: {},
      create: {
        id: batchId,
        productId: p.id,
        number: "LOCAL-" + code,
        quantity: 10,
        manufactured: new Date("2026-01-01"),
        expires: new Date("2030-01-01"),
        agency: manufacturer.agency,
        approvalStatus: "approved",
        activationFeeKobo: 0,
        paidAt: new Date(),
        reviewReason: "LOCAL TEST FIXTURE ONLY — not a regulatory approval",
      },
    });
    await db.productCode.upsert({
      where: { value: code },
      update: {},
      create: { value: code, batchId, type: "qr" },
    });
    await QRCode.toFile(`.local/paid-service-qr/${code}.png`, code, {
      width: 600,
      margin: 4,
    });
    console.log(`${p.name}: ${code}`);
  }
} finally {
  await db.$disconnect();
}
