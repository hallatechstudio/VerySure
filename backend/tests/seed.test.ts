import { test } from "node:test";
import assert from "node:assert/strict";
const target = new URL(
  process.env.TEST_DATABASE_URL || "postgresql://invalid/invalid",
);
assert.ok(
  ["localhost", "127.0.0.1"].includes(target.hostname) &&
    target.pathname === "/verysure_test",
  "Seed tests require local verysure_test.",
);
process.env.DATABASE_URL = target.toString();
process.env.NODE_ENV = "test";
const { db } = await import("../src/db.js");
const { seedDatabase } = await import("../prisma/seed.js");
const { checkPassword } = await import("../src/security.js");
test("normal seed creates one administrator without sample data and preserves existing credentials", async () => {
  try {
    await db.$executeRawUnsafe(
      'TRUNCATE TABLE "User", "Advert", "OtpChallenge", "Counter" CASCADE',
    );
    const account = await seedDatabase();
    assert.equal(await db.user.count(), 1);
    const admin = await db.user.findUniqueOrThrow({
      where: { id: account.id },
    });
    assert.equal(admin.role, "admin");
    assert.equal(admin.isSuperAdmin, true);
    assert.ok(
      await checkPassword(
        process.env.SEED_ADMIN_PASSWORD || process.env.SEED_PASSWORD!,
        admin.passwordHash,
      ),
    );
    assert.equal(
      (await db.wallet.findUniqueOrThrow({ where: { userId: admin.id } }))
        .balanceKobo,
      0,
    );
    for (const count of await Promise.all([
      db.manufacturer.count(),
      db.product.count(),
      db.batch.count(),
      db.report.count(),
      db.advert.count(),
    ]))
      assert.equal(count, 0);
    await seedDatabase();
    assert.equal(await db.user.count(), 1);
    assert.equal(
      (await db.user.findUniqueOrThrow({ where: { id: admin.id } }))
        .passwordHash,
      admin.passwordHash,
    );
  } finally {
    await db.$disconnect();
  }
});
