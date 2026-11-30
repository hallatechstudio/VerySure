import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { db } from "../src/db.js";
import { config } from "../src/config.js";
import { hashPassword } from "../src/security.js";
import { z } from "zod";

const url = new URL(config.DATABASE_URL);
if (
  !process.argv.includes("--reset-local-to-one-admin") ||
  config.NODE_ENV === "production" ||
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  url.pathname !== "/verysure" ||
  url.port !== "55432"
) {
  throw new Error(
    "Reset requires --reset-local-to-one-admin and the dedicated localhost:55432/verysure database. Hosted and test databases are refused.",
  );
}
try {
  const existing =
    (await db.user.findFirst({
      where: { role: "admin", email: "admin.test@verysure.ng" },
    })) ||
    (await db.user.findFirst({
      where: { role: "admin" },
      orderBy: { createdAt: "asc" },
    }));
  const backupDirectory = path.resolve(".local/backups");
  await mkdir(backupDirectory, { recursive: true });
  const backup = path.join(
    backupDirectory,
    `verysure-before-one-admin-${new Date().toISOString().replace(/[:.]/g, "-")}.dump`,
  );
  const saved = spawnSync(
    "C:/Program Files/PostgreSQL/17/bin/pg_dump.exe",
    ["--format=custom", "--file", backup, "--no-owner", "--no-acl"],
    {
      windowsHide: true,
      encoding: "utf8",
      env: {
        ...process.env,
        PGHOST: url.hostname,
        PGPORT: url.port,
        PGDATABASE: "verysure",
        PGUSER: decodeURIComponent(url.username),
        PGPASSWORD: decodeURIComponent(url.password),
      },
    },
  );
  if (saved.status !== 0 || !(await stat(backup)).size)
    throw new Error(
      `Backup failed; no reset performed. ${saved.error?.message || saved.stderr || "Empty backup"}`,
    );
  const fallback = existing
    ? undefined
    : {
        id: "910006",
        email: z
          .email()
          .parse(process.env.SEED_ADMIN_EMAIL || "admin.test@verysure.ng"),
        passwordHash: await hashPassword(
          z
            .string()
            .min(12)
            .parse(
              process.env.SEED_ADMIN_PASSWORD || process.env.SEED_PASSWORD,
            ),
        ),
        phone: process.env.SEED_ADMIN_PHONE || "08099001006",
        address: "Verysure administration",
      };
  const account = await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`LOCK TABLE "User" IN ACCESS EXCLUSIVE MODE`;
      const count = await tx.user.count();
      const retained = existing
        ? await tx.user.findUniqueOrThrow({ where: { id: existing.id } })
        : fallback!;
      await tx.$executeRawUnsafe(
        'TRUNCATE TABLE "User", "OtpChallenge", "Advert", "Counter" RESTART IDENTITY CASCADE',
      );
      const admin = await tx.user.create({
        data: {
          ...retained,
          name: "Platform Administrator",
          role: "admin",
          status: "active",
          company: null,
          organization: null,
          locationEnabled: false,
          lastLat: null,
          lastLng: null,
          lastSeenAt: null,
          wallet: { create: {} },
        },
        select: { id: true, email: true },
      });
      await tx.auditLog.create({
        data: {
          actorId: admin.id,
          action: "platform.local-reset",
          targetId: admin.id,
          details: { previousUsers: count, retainedAdmin: Boolean(existing) },
        },
      });
      return admin;
    },
    { timeout: 30000 },
  );
  const counts = {
    users: await db.user.count(),
    manufacturers: await db.manufacturer.count(),
    products: await db.product.count(),
    batches: await db.batch.count(),
    verifications: await db.verification.count(),
    reports: await db.report.count(),
    adverts: await db.advert.count(),
  };
  if (
    counts.users !== 1 ||
    Object.entries(counts).some(
      ([key, value]) => key !== "users" && value !== 0,
    )
  )
    throw new Error("Unexpected reset counts; review the local database.");
  await writeFile(
    ".local/REVIEW-LOGINS.md",
    `# Local administrator\n\nOnly one account remains.\n\n- Email: ${account.email}\n- Verysure ID: ${account.id}\n- Password: ${existing ? "unchanged from the existing Admin account" : "SEED_ADMIN_PASSWORD or SEED_PASSWORD in backend/.env"}\n- Sign in: http://localhost:8081/admin\n\nCreate NAFDAC officers from the Admin dashboard. Companies register on the website; buyers register in the mobile app.\n\nA private database backup was created before the reset.\n`,
  );
  console.log(
    JSON.stringify(
      { account, counts, backup, passwordPreserved: Boolean(existing) },
      null,
      2,
    ),
  );
} finally {
  await db.$disconnect();
}
