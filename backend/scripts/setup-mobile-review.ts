import { mkdir, writeFile } from "node:fs/promises";
import { db } from "../src/db.js";
import { config } from "../src/config.js";
import { hashPassword } from "../src/security.js";
import { z } from "zod";
const target = new URL(config.DATABASE_URL);
if (
  !process.argv.includes("--create-local-mobile-accounts") ||
  config.NODE_ENV === "production" ||
  !["localhost", "127.0.0.1"].includes(target.hostname) ||
  target.port !== "55432" ||
  target.pathname !== "/verysure"
)
  throw new Error(
    "Only explicit local localhost:55432/verysure review setup is allowed.",
  );
const password = z
  .string()
  .min(12)
  .max(128)
  .parse(process.env.REVIEW_ACCOUNT_PASSWORD);
try {
  const passwordHash = await hashPassword(password);
  const accounts = await db.$transaction(async (tx) => {
    await tx.$executeRaw`LOCK TABLE "User" IN SHARE ROW EXCLUSIVE MODE`;
    const admin = await tx.user.findFirstOrThrow({
      where: { role: "admin", status: "active" },
    });
    const results = [];
    for (const definition of [
      {
        id: "910001",
        name: "Consumer Review",
        email: "consumer.test@verysure.ng",
        phone: "08099001001",
        role: "consumer" as const,
      },
      {
        id: "910002",
        name: "Retailer Review",
        email: "retailer.test@verysure.ng",
        phone: "08099001002",
        role: "retailer" as const,
        company: "Client Review Stores",
      },
    ]) {
      const existing = await tx.user.findMany({
        where: { role: definition.role },
        select: { id: true, email: true },
      });
      if (existing.length > 1)
        throw new Error(
          `Multiple ${definition.role} accounts already exist; all records were preserved.`,
        );
      if (existing.length) {
        results.push({ ...existing[0], role: definition.role, created: false });
        continue;
      }
      const user = await tx.user.create({
        data: {
          ...definition,
          passwordHash,
          address: "Local client review",
          wallet: { create: {} },
          notifications: {
            create: {
              title: "Welcome to Verysure",
              body: "Product verification is free. Start with an approved, activated product QR code.",
            },
          },
        },
        select: { id: true, email: true, role: true },
      });
      await tx.auditLog.create({
        data: {
          actorId: admin.id,
          action: "account.local-mobile-review-create",
          targetId: user.id,
        },
      });
      results.push({ ...user, created: true });
    }
    return results;
  });
  await mkdir(".local", { recursive: true });
  await writeFile(
    ".local/MOBILE-REVIEW-LOGINS.md",
    `# Local mobile review accounts\n\n${accounts.map((item) => `- ${item.role}: ${item.email} — ${item.created ? `password: ${password}` : "existing password preserved"}`).join("\n")}\n\nBoth roles use the Android/iOS app. No products, scans, reports or wallet funds were seeded. See docs/MOBILE-REVIEW.md for the full test flow.\n`,
  );
  console.log(
    JSON.stringify(
      {
        accounts,
        users: await db.user.groupBy({ by: ["role"], _count: true }),
      },
      null,
      2,
    ),
  );
} finally {
  await db.$disconnect();
}
