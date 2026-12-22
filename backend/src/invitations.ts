import { createHash, randomBytes, randomInt } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db, type Tx } from "./db.js";
import { authenticate, allow } from "./auth.js";
import { config } from "./config.js";
import { requireValue, hashPassword } from "./security.js";
import { agencyCode } from "./certifying-bodies.js";
import { invitationEmail } from "./emails.js";
import { invitationMailProvider, sendEmail } from "./mail.js";

const tokenInput = z.string().regex(/^[a-f0-9]{64}$/);
const digest = (token: string) =>
  createHash("sha256").update(`invite:${token}`).digest("hex");
const safeSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  organization: true,
  invitedBy: true,
  expiresAt: true,
  acceptedAt: true,
  revokedAt: true,
  deliveryStatus: true,
  sentAt: true,
  createdAt: true,
  inviter: { select: { name: true } },
} as const;
const statusOf = (row: {
  acceptedAt: Date | null;
  revokedAt: Date | null;
  expiresAt: Date;
  deliveryStatus: string;
}) =>
  row.acceptedAt
    ? "accepted"
    : row.revokedAt
      ? "revoked"
      : row.expiresAt < new Date()
        ? "expired"
        : row.deliveryStatus === "sent"
          ? "pending"
          : row.deliveryStatus;
async function checkAuthority(tx: Tx, actorId: string, role: string) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id=${actorId} FOR SHARE`;
  const actor = await tx.user.findUnique({ where: { id: actorId } });
  requireValue(
    actor?.status === "active" && actor.role === "admin",
    "Administrator access is required.",
    403,
  );
  requireValue(
    role !== "admin" || actor.isSuperAdmin,
    "Only Super Admin can invite or manage administrators.",
    403,
  );
  return actor;
}
async function usable(tx: Tx, hash: string) {
  const row = await tx.accountInvitation.findUnique({
    where: { tokenHash: hash },
    include: { inviter: true },
  });
  requireValue(
    row &&
      !row.acceptedAt &&
      !row.revokedAt &&
      row.expiresAt > new Date() &&
      row.deliveryStatus !== "failed",
    "This invitation has expired, was cancelled or has already been used. Ask the sender for a new invitation.",
    410,
  );
  await checkAuthority(tx, row.invitedBy, row.role);
  if (row.role === "monitor")
    requireValue(
      await tx.certifyingBody.findFirst({
        where: { code: row.organization!, active: true },
      }),
      "This certifying body is inactive. Contact the administrator.",
      410,
    );
  return row;
}
async function deliver(
  row: {
    id: string;
    email: string;
    name: string;
    role: string;
    organization: string | null;
    expiresAt: Date;
  },
  token: string,
  inviter: string,
) {
  const hash = digest(token);
  const link = new URL("/accept-invite", config.WEB_APP_URL);
  link.hash = new URLSearchParams({ token }).toString();
  try {
    await sendEmail(
      invitationEmail({
        to: row.email,
        name: row.name,
        inviter,
        role:
          row.role === "admin"
            ? "Administrator"
            : `${row.organization} officer`,
        url: link.toString(),
        expiresAt: row.expiresAt,
      }),
      invitationMailProvider(),
    );
    await db.accountInvitation.updateMany({
      where: { id: row.id, tokenHash: hash, revokedAt: null },
      data: { deliveryStatus: "sent", sentAt: new Date() },
    });
  } catch (error) {
    await db.accountInvitation.updateMany({
      where: { id: row.id, tokenHash: hash, acceptedAt: null },
      data: { deliveryStatus: "failed", tokenHash: null },
    });
    throw error;
  }
}
export async function invitationRoutes(app: FastifyInstance) {
  app.get(
    "/api/admin/invitations",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["admin"]);
      const query = z
        .object({
          cursor: z.uuid().optional(),
          role: z.enum(["admin", "monitor"]).optional(),
          organization: agencyCode.optional(),
        })
        .parse(req.query);
      const where = {
        ...(!req.actor.isSuperAdmin
          ? { role: "monitor" as const }
          : query.role
            ? { role: query.role }
            : {}),
        ...(query.organization ? { organization: query.organization } : {}),
      };
      const [items, total] = await db.$transaction([
        db.accountInvitation.findMany({
          where,
          select: safeSelect,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 51,
          ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
        }),
        db.accountInvitation.count({ where }),
      ]);
      return {
        items: items
          .slice(0, 50)
          .map((row) => ({ ...row, status: statusOf(row) })),
        total,
        nextCursor: items.length > 50 ? items[49].id : null,
        emailReady: !!invitationMailProvider(),
      };
    },
  );
  app.post(
    "/api/admin/invitations",
    {
      preHandler: authenticate,
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    },
    async (req) => {
      allow(req, ["admin"]);
      const input = z
        .object({
          name: z.string().trim().min(2).max(200),
          email: z
            .email()
            .max(254)
            .transform((value) => value.toLowerCase()),
          role: z.enum(["admin", "monitor"]),
          organization: agencyCode.optional(),
        })
        .strict()
        .parse(req.body);
      requireValue(
        invitationMailProvider(),
        "Email invitations are not configured. Configure Zoho CPaaS or Resend first.",
        503,
      );
      requireValue(
        input.role === "monitor" ? !!input.organization : !input.organization,
        "Choose a certifying body for officers only.",
      );
      const token = randomBytes(32).toString("hex");
      const row = await db.$transaction(async (tx) => {
        const actor = await checkAuthority(tx, req.actor.id, input.role);
        requireValue(
          !(await tx.user.findUnique({ where: { email: input.email } })),
          "This email already has an account. Manage it from Users instead.",
          409,
        );
        if (input.organization)
          requireValue(
            await tx.certifyingBody.findFirst({
              where: { code: input.organization, active: true },
            }),
            "Choose an active certifying body.",
          );
        requireValue(
          !(await tx.accountInvitation.findUnique({
            where: { email: input.email },
          })),
          "An invitation already exists for this email. Resend or review it from Invitations.",
          409,
        );
        const invitation = await tx.accountInvitation.create({
          data: {
            ...input,
            invitedBy: actor.id,
            tokenHash: digest(token),
            expiresAt: new Date(Date.now() + 48 * 3600000),
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: "invitation.create",
            targetId: invitation.id,
            details: { role: input.role, organization: input.organization },
          },
        });
        return invitation;
      });
      await deliver(row, token, req.actor.name);
      return {
        id: row.id,
        email: row.email,
        sent: true,
        expiresAt: row.expiresAt,
      };
    },
  );
  app.post(
    "/api/admin/invitations/:id/:action",
    {
      preHandler: authenticate,
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    },
    async (req) => {
      allow(req, ["admin"]);
      const { id, action } = z
        .object({ id: z.uuid(), action: z.enum(["resend", "revoke"]) })
        .parse(req.params);
      if (action === "resend")
        requireValue(
          invitationMailProvider(),
          "Email invitations are not configured.",
          503,
        );
      const token = randomBytes(32).toString("hex");
      const row = await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "AccountInvitation" WHERE id=${id} FOR UPDATE`;
        const existing = await tx.accountInvitation.findUnique({
          where: { id },
        });
        requireValue(existing, "Invitation not found.", 404);
        await checkAuthority(tx, req.actor.id, existing.role);
        requireValue(
          !existing.acceptedAt,
          "This invitation has already been accepted.",
          409,
        );
        if (action === "resend") {
          requireValue(
            !(await tx.user.findUnique({ where: { email: existing.email } })),
            "An account already exists for this email.",
            409,
          );
          requireValue(
            existing.deliveryStatus !== "sending" ||
              Date.now() - existing.updatedAt.getTime() > 60000,
            "This invitation is still being sent. Please wait before resending.",
            409,
          );
          if (existing.organization)
            requireValue(
              await tx.certifyingBody.findFirst({
                where: { code: existing.organization, active: true },
              }),
              "Activate the certifying body before resending.",
            );
        }
        const updated = await tx.accountInvitation.update({
          where: { id },
          data:
            action === "revoke"
              ? { revokedAt: new Date(), tokenHash: null }
              : {
                  invitedBy: req.actor.id,
                  revokedAt: null,
                  tokenHash: digest(token),
                  deliveryStatus: "sending",
                  sentAt: null,
                  expiresAt: new Date(Date.now() + 48 * 3600000),
                },
        });
        await tx.auditLog.create({
          data: {
            actorId: req.actor.id,
            action: `invitation.${action}`,
            targetId: id,
          },
        });
        return updated;
      });
      if (action === "resend") await deliver(row, token, req.actor.name);
      return { ok: true };
    },
  );
  app.post(
    "/api/auth/invitations/inspect",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (req) => {
      const { token } = z
        .object({ token: tokenInput })
        .strict()
        .parse(req.body);
      const row = await db.$transaction((tx) => usable(tx, digest(token)));
      return {
        name: row.name,
        email: row.email,
        role: row.role,
        organization: row.organization,
        expiresAt: row.expiresAt,
        invitedBy: row.inviter.name,
      };
    },
  );
  app.post(
    "/api/auth/invitations/accept",
    { config: { rateLimit: { max: 10, timeWindow: "15 minutes" } } },
    async (req, reply) => {
      const input = z
        .object({
          token: tokenInput,
          phone: z
            .string()
            .regex(/^\+?[\d\s-]{10,15}$/)
            .transform((value) => value.replace(/[\s-]/g, "")),
          address: z.string().trim().min(2).max(500),
          password: z.string().min(12).max(128),
          confirmPassword: z.string().min(12).max(128),
        })
        .strict()
        .refine(
          (value) => value.password === value.confirmPassword,
          "Passwords do not match.",
        )
        .parse(req.body);
      const hash = digest(input.token);
      const passwordHash = await hashPassword(input.password);
      const account = await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "AccountInvitation" WHERE "tokenHash"=${hash} FOR UPDATE`;
        const row = await usable(tx, hash);
        requireValue(
          !(await tx.user.findUnique({ where: { email: row.email } })),
          "This email already has an account. Sign in or contact the administrator.",
          409,
        );
        let id = String(randomInt(100000, 1000000));
        while (await tx.user.findUnique({ where: { id } }))
          id = String(randomInt(100000, 1000000));
        const user = await tx.user.create({
          data: {
            id,
            email: row.email,
            name: row.name,
            role: row.role,
            organization: row.organization,
            isSuperAdmin: false,
            passwordHash,
            phone: input.phone,
            address: input.address,
            wallet: { create: {} },
            notifications: {
              create: {
                title: "Welcome to your workspace",
                body: "Your invitation is accepted. Your account is ready.",
              },
            },
          },
          select: { id: true, role: true },
        });
        await tx.accountInvitation.update({
          where: { id: row.id },
          data: { acceptedAt: new Date(), tokenHash: null },
        });
        await tx.auditLog.create({
          data: {
            actorId: row.invitedBy,
            action: "invitation.accept",
            targetId: user.id,
            details: { invitationId: row.id, role: row.role },
          },
        });
        return user;
      });
      reply.clearCookie("vs_session", { path: "/" });
      return {
        ok: true,
        role: account.role,
        loginPath: account.role === "admin" ? "/admin" : "/",
      };
    },
  );
}
