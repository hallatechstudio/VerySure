import "dotenv/config";
import { randomInt } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { db } from "../src/db.js";
import { hashPassword, checkPassword } from "../src/security.js";
const url = new URL(process.env.DATABASE_URL || "");
if (
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  url.port !== "55432" ||
  url.pathname !== "/verysure"
)
  throw new Error("This helper only creates the local SON review account.");
const email = "son.test@verysure.ng";
const password = "ClientTest26";
try {
  const body = await db.certifyingBody.findUnique({ where: { code: "SON" } });
  if (!body?.active)
    throw new Error(
      "Apply the certifying-body migration and activate SON first.",
    );
  let user = await db.user.findUnique({ where: { email } });
  if (user && (user.role !== "monitor" || user.organization !== "SON"))
    throw new Error(
      "This email is already used by a different account; no changes made.",
    );
  if (!user) {
    let id = String(randomInt(100000, 1000000));
    while (await db.user.findUnique({ where: { id } }))
      id = String(randomInt(100000, 1000000));
    user = await db.user.create({
      data: {
        id,
        name: "SON Review Officer",
        email,
        phone: "+2348099100007",
        address: "Local SON review workspace",
        role: "monitor",
        organization: "SON",
        status: "active",
        mustChangePassword: true,
        passwordHash: await hashPassword(password),
        wallet: { create: {} },
      },
    });
  }
  const matches = await checkPassword(password, user.passwordHash);
  await mkdir(".local", { recursive: true });
  await writeFile(
    ".local/SON-REVIEW-LOGIN.md",
    `# Local SON review login\n\nEmail: ${email}\n${matches ? `Initial password: ${password}` : "Existing password preserved; the initial password was already changed."}\nWebsite: http://localhost:8081 (regular web login, not /admin)\nFirst login requires a new password of at least 12 characters.\n`,
  );
  console.log(
    matches
      ? "Local SON officer ready. Initial credentials recorded in backend/.local/SON-REVIEW-LOGIN.md."
      : "Existing SON officer preserved; its password was already changed.",
  );
} finally {
  await db.$disconnect();
}
