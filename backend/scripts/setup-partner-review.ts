import { writeFile, mkdir } from "node:fs/promises";
import { db } from "../src/db.js";
import { config } from "../src/config.js";
import { hashPassword } from "../src/security.js";
import { z } from "zod";

// Explicit, additive local review setup. Normal db:seed still creates only Admin.
const url = new URL(config.DATABASE_URL);
if (
  !process.argv.includes("--create-local-review-accounts") ||
  config.NODE_ENV === "production" ||
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  url.port !== "55432" ||
  url.pathname !== "/verysure"
)
  throw new Error(
    "Review accounts require --create-local-review-accounts and localhost:55432/verysure. Hosted databases are refused.",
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
    const definitions = [
      {
        id: "910004",
        role: "manufacturer" as const,
        email: "manufacturer.test@verysure.ng",
        name: "Manufacturer Review Owner",
        phone: "08099001004",
      },
      {
        id: "910005",
        role: "monitor" as const,
        email: "nafdac.test@verysure.ng",
        name: "NAFDAC Review Officer",
        phone: "08099001005",
      },
    ];
    const results = [];
    for (const item of definitions) {
      const sameRole = await tx.user.findMany({
        where: { role: item.role },
        select: { id: true, email: true },
      });
      if (
        sameRole.length > 1 ||
        (item.role === "manufacturer" &&
          sameRole.some((account) => account.email !== item.email))
      )
        throw new Error(
          `Other ${item.role} accounts exist. They have been preserved; review the local database before adding another.`,
        );
      const existing =
        item.role === "monitor" && sameRole.length === 1
          ? await tx.user.findUniqueOrThrow({ where: { id: sameRole[0].id } })
          : await tx.user.findUnique({ where: { email: item.email } });
      if (existing) {
        if (existing.role !== item.role)
          throw new Error("Review email belongs to a different role.");
        const reset = process.argv.includes("--reset-existing-review-password");
        if (reset) {
          await tx.user.update({
            where: { id: existing.id },
            data: {
              passwordHash,
              mustChangePassword: item.role === "monitor",
              status: "active",
            },
          });
          await tx.session.deleteMany({ where: { userId: existing.id } });
          await tx.auditLog.create({
            data: {
              actorId: admin.id,
              action: "account.local-review-password-reset",
              targetId: existing.id,
            },
          });
        }
        results.push({
          email: existing.email,
          role: item.role,
          created: false,
          passwordReady: reset,
        });
        continue;
      }
      await tx.user.create({
        data: {
          ...item,
          passwordHash,
          address: "Local client review",
          wallet: { create: {} },
          ...(item.role === "monitor"
            ? { organization: "NAFDAC", mustChangePassword: true }
            : {
                company: "Verysure Review Manufacturing",
                manufacturer: {
                  create: {
                    name: "Verysure Review Manufacturing",
                    rc: "RC-LOCAL-REVIEW-001",
                    category: "Packaged foods and beverages",
                    agency: "NAFDAC",
                    status: "pending",
                  },
                },
              }),
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: admin.id,
          action:
            item.role === "monitor"
              ? "monitor.create"
              : "manufacturer.local-review-create",
          targetId: item.id,
        },
      });
      await tx.notification.create({
        data: {
          userId: item.id,
          title:
            item.role === "monitor"
              ? "Complete your password setup"
              : "Company application submitted",
          body:
            item.role === "monitor"
              ? "Change your initial password before using the review workspace."
              : "Your company is pending NAFDAC review. Add your supporting registration pictures from Company & account.",
        },
      });
      results.push({
        email: item.email,
        role: item.role,
        created: true,
        passwordReady: true,
      });
    }
    const officer = await tx.user.findFirstOrThrow({
      where: { role: "monitor", organization: "NAFDAC" },
    });
    if (results.some((item) => item.role === "manufacturer" && item.created))
      await tx.notification.create({
        data: {
          userId: officer.id,
          title: "Company application awaiting review",
          body: "Verysure Review Manufacturing submitted a company application. Open Company applications to review it.",
        },
      });
    return results;
  });
  await mkdir(".local", { recursive: true });
  await writeFile(
    ".local/PARTNER-REVIEW-LOGINS.md",
    `# Local partner review accounts\n\nWebsite: http://localhost:8081 → Log in\n\n${accounts.map((account) => `- ${account.role === "monitor" ? "NAFDAC" : "Manufacturer"}: ${account.email} — ${account.passwordReady ? `initial password: ${password}` : "existing password preserved"}`).join("\n")}\n\nNAFDAC must choose a new password (12+ characters) on first sign-in. Manufacturer starts pending; approve it using the NAFDAC account. No products, batches or payment balances were fabricated.\n\nAdmin remains at http://localhost:8081/admin with its existing credentials.\n`,
  );
  console.log(
    JSON.stringify(
      {
        accounts,
        users: await db.user.groupBy({ by: ["role"], _count: true }),
        company: await db.manufacturer.findFirst({
          select: { name: true, status: true },
        }),
      },
      null,
      2,
    ),
  );
} finally {
  await db.$disconnect();
}
