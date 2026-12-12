import { z } from "zod";
import { db } from "../src/db.js";
import { config } from "../src/config.js";
import { hashPassword } from "../src/security.js";

// The normal seed provisions one administrator only. Rich test fixtures live
// under tests/fixtures and refuse every database except local verysure_test.
export async function seedDatabase() {
  if (
    !["localhost", "127.0.0.1"].includes(new URL(config.DATABASE_URL).hostname)
  )
    throw new Error(
      "Default seeding is local only. Use admin:create for a hosted database.",
    );
  if (config.NODE_ENV === "production")
    throw new Error("Use the explicit admin:create command in production.");
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`LOCK TABLE "User" IN SHARE ROW EXCLUSIVE MODE`;
    const existing = await tx.user.findFirst({
      where: { role: "admin" },
      select: { id: true, email: true },
    });
    if (existing) return existing;
    const email = z
      .email()
      .parse(process.env.SEED_ADMIN_EMAIL || "admin.test@verysure.ng")
      .toLowerCase();
    const password = z
      .string()
      .min(12)
      .max(128)
      .parse(process.env.SEED_ADMIN_PASSWORD || process.env.SEED_PASSWORD);
    if (await tx.user.findUnique({ where: { email } }))
      throw new Error(
        "That email already belongs to a non-admin account. Use explicit owner provisioning.",
      );
    const id = process.env.SEED_ADMIN_ID || "910006";
    z.string()
      .regex(/^\d{6}$/)
      .parse(id);
    return tx.user.create({
      data: {
        id,
        email,
        name: "Platform Administrator",
        phone: process.env.SEED_ADMIN_PHONE || "08099001006",
        passwordHash: await hashPassword(password),
        role: "admin",
        isSuperAdmin: true,
        address: "Verysure administration",
        wallet: { create: {} },
      },
      select: { id: true, email: true },
    });
  });
}
if (process.argv[1]?.replace(/\\/g, "/").endsWith("/prisma/seed.ts")) {
  try {
    const account = await seedDatabase();
    console.log(
      `Administrator ready: ${account.email}. No sample accounts or products were created.`,
    );
  } finally {
    await db.$disconnect();
  }
}
