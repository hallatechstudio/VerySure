import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "./db.js";
import { authenticate, allow } from "./auth.js";
import { requireValue } from "./security.js";
export const agencyCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z][A-Z0-9-]{1,29}$/);
export async function activeAgency(code: string) {
  return !!(await db.certifyingBody.findFirst({
    where: { code, active: true },
  }));
}
export async function certifyingBodyRoutes(app: FastifyInstance) {
  app.get("/api/certifying-bodies", async () => ({
    items: await db.certifyingBody.findMany({
      where: { active: true },
      orderBy: { code: "asc" },
      select: { code: true, name: true },
    }),
  }));
  app.get(
    "/api/admin/certifying-bodies",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["admin"]);
      const bodies = await db.certifyingBody.findMany({
        orderBy: { code: "asc" },
      });
      const [officers, companies] = await Promise.all([
        db.user.groupBy({
          by: ["organization"],
          where: { role: "monitor" },
          _count: true,
        }),
        db.manufacturer.groupBy({ by: ["agency"], _count: true }),
      ]);
      return {
        items: bodies.map((body) => ({
          ...body,
          officerCount:
            officers.find((item) => item.organization === body.code)?._count ??
            0,
          manufacturerCount:
            companies.find((item) => item.agency === body.code)?._count ?? 0,
        })),
      };
    },
  );
  app.post(
    "/api/admin/certifying-bodies",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["admin"]);
      const input = z
        .object({ code: agencyCode, name: z.string().trim().min(2).max(200) })
        .strict()
        .parse(req.body);
      return db.$transaction(async (tx) => {
        const body = await tx.certifyingBody.create({ data: input });
        await tx.auditLog.create({
          data: {
            actorId: req.actor.id,
            action: "certifying_body.create",
            targetId: body.code,
            details: input,
          },
        });
        return body;
      });
    },
  );
  app.patch(
    "/api/admin/certifying-bodies/:code",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["admin"]);
      const { code } = z.object({ code: agencyCode }).parse(req.params);
      const input = z
        .object({
          name: z.string().trim().min(2).max(200),
          active: z.boolean(),
        })
        .strict()
        .parse(req.body);
      return db.$transaction(async (tx) => {
        requireValue(
          await tx.certifyingBody.findUnique({ where: { code } }),
          "Certifying body not found.",
          404,
        );
        const body = await tx.certifyingBody.update({
          where: { code },
          data: input,
        });
        if (!input.active)
          await tx.session.deleteMany({
            where: { user: { role: "monitor", organization: code } },
          });
        await tx.auditLog.create({
          data: {
            actorId: req.actor.id,
            action: "certifying_body.update",
            targetId: code,
            details: input,
          },
        });
        return body;
      });
    },
  );
}
