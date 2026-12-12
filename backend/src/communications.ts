import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "./db.js";
import { authenticate, allow } from "./auth.js";
import { id, key, text } from "./validation.js";
import { requireValue } from "./security.js";
const role = z.enum([
  "consumer",
  "retailer",
  "wholesaler",
  "manufacturer",
  "monitor",
  "admin",
]);
const audience = z
  .object({
    allUsers: z.boolean().default(false),
    roles: z.array(role).max(6).default([]),
  })
  .superRefine((value, ctx) => {
    if (!value.allUsers && !value.roles.length)
      ctx.addIssue({
        code: "custom",
        message: "Choose at least one user category or everyone.",
      });
    if (value.allUsers && value.roles.length)
      ctx.addIssue({
        code: "custom",
        message: "Choose everyone or specific categories.",
      });
  });
async function recipients(allUsers: boolean, roles: z.infer<typeof role>[]) {
  const agencies = await db.certifyingBody.findMany({
    where: { active: true },
    select: { code: true },
  });
  return {
    status: "active" as const,
    ...(allUsers ? {} : { role: { in: roles } }),
    OR: [
      { role: { not: "monitor" as const } },
      {
        role: "monitor" as const,
        organization: { in: agencies.map((body) => body.code) },
      },
    ],
  };
}
export async function communicationRoutes(app: FastifyInstance) {
  app.get("/api/notifications", { preHandler: authenticate }, async (req) => {
    const query = z.object({ cursor: id.optional() }).parse(req.query);
    const [rows, total] = await Promise.all([
      db.notification.findMany({
        where: { userId: req.actor.id },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 51,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      }),
      db.notification.count({ where: { userId: req.actor.id } }),
    ]);
    return {
      items: rows.slice(0, 50).map(({ createdAt, ...row }) => ({
        ...row,
        date: createdAt.toISOString(),
      })),
      total,
      nextCursor: rows.length > 50 ? rows[49].id : null,
    };
  });
  app.post(
    "/api/admin/notifications/preview",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["admin"]);
      const input = audience.parse(req.body);
      const groups = await db.user.groupBy({
        by: ["role"],
        where: await recipients(input.allUsers, input.roles),
        _count: true,
      });
      return {
        recipientCount: groups.reduce((sum, item) => sum + item._count, 0),
        groups: groups.map((item) => ({ role: item.role, count: item._count })),
      };
    },
  );
  app.post(
    "/api/admin/notifications/send",
    {
      preHandler: authenticate,
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    },
    async (req) => {
      allow(req, ["admin"]);
      const input = audience
        .safeExtend({ title: text(), body: text(5000), idempotencyKey: key })
        .parse(req.body);
      const roles = [...new Set(input.roles)].sort();
      return db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM "User" WHERE id=${req.actor.id} FOR UPDATE`;
          const existing = await tx.notificationBroadcast.findUnique({
            where: {
              createdBy_idempotencyKey: {
                createdBy: req.actor.id,
                idempotencyKey: input.idempotencyKey,
              },
            },
          });
          if (existing) {
            requireValue(
              existing.title === input.title &&
                existing.body === input.body &&
                existing.allUsers === input.allUsers &&
                JSON.stringify([...existing.roles].sort()) ===
                  JSON.stringify(roles),
              "This send request was already used with different content.",
              409,
            );
            return {
              id: existing.id,
              recipientCount: existing.recipientCount,
              alreadySent: true,
            };
          }
          const users = await tx.user.findMany({
            where: await recipients(input.allUsers, roles),
            select: { id: true },
          });
          requireValue(
            users.length > 0,
            "No active users match this audience.",
            400,
          );
          const broadcast = await tx.notificationBroadcast.create({
            data: {
              createdBy: req.actor.id,
              idempotencyKey: input.idempotencyKey,
              title: input.title,
              body: input.body,
              roles,
              allUsers: input.allUsers,
              recipientCount: users.length,
            },
          });
          for (let offset = 0; offset < users.length; offset += 1000)
            await tx.notification.createMany({
              data: users.slice(offset, offset + 1000).map((user) => ({
                userId: user.id,
                title: input.title,
                body: input.body,
                broadcastId: broadcast.id,
              })),
            });
          await tx.auditLog.create({
            data: {
              actorId: req.actor.id,
              action: "notification.broadcast",
              targetId: broadcast.id,
              details: {
                allUsers: input.allUsers,
                roles,
                recipientCount: users.length,
              },
            },
          });
          return {
            id: broadcast.id,
            recipientCount: users.length,
            alreadySent: false,
          };
        },
        { timeout: 20000 },
      );
    },
  );
  app.get(
    "/api/admin/notifications/sent",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["admin"]);
      const query = z
        .object({
          cursor: id.optional(),
          search: z.string().trim().max(100).default(""),
        })
        .parse(req.query);
      const where = query.search
        ? { title: { contains: query.search, mode: "insensitive" as const } }
        : {};
      const [rows, total] = await Promise.all([
        db.notificationBroadcast.findMany({
          where,
          include: { author: { select: { name: true } } },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 51,
          ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
        }),
        db.notificationBroadcast.count({ where }),
      ]);
      const read = await db.notification.groupBy({
        by: ["broadcastId"],
        where: {
          broadcastId: { in: rows.slice(0, 50).map((row) => row.id) },
          read: true,
        },
        _count: true,
      });
      return {
        items: rows
          .slice(0, 50)
          .map(({ idempotencyKey: _idempotencyKey, ...row }) => ({
            ...row,
            readCount:
              read.find((item) => item.broadcastId === row.id)?._count ?? 0,
          })),
        total,
        nextCursor: rows.length > 50 ? rows[49].id : null,
      };
    },
  );
}
