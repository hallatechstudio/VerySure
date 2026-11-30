import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "./db.js";
import { authenticate, allow } from "./auth.js";
import { id } from "./validation.js";
import { photoUrl } from "./state.js";

const queryInput = z.object({
  cursor: id.optional(),
  search: z.string().trim().max(100).default(""),
});
const paging = (cursor?: string) => ({
  orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }],
  take: 51,
  ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
});
const page = <T extends { id: string }>(items: T[]) => ({
  items: items.slice(0, 50),
  nextCursor: items.length > 50 ? items[49].id : null,
});
export async function mobileRoutes(app: FastifyInstance) {
  app.get("/api/mobile/reports", { preHandler: authenticate }, async (req) => {
    allow(req, ["consumer", "retailer", "wholesaler"]);
    const query = queryInput.parse(req.query);
    const items = await db.report.findMany({
      where: {
        userId: req.actor.id,
        ...(query.search
          ? {
              product: { contains: query.search, mode: "insensitive" as const },
            }
          : {}),
      },
      ...paging(query.cursor),
    });
    return page(
      items.map(
        ({
          assignedToId: _assignedToId,
          photoId,
          createdAt,
          latitude,
          longitude,
          ...item
        }) => ({
          ...item,
          date: createdAt.toISOString(),
          photo: photoId ? photoUrl(photoId) : undefined,
          location:
            latitude !== null && longitude !== null
              ? { latitude, longitude }
              : undefined,
        }),
      ),
    );
  });
  app.get("/api/mobile/messages", { preHandler: authenticate }, async (req) => {
    allow(req, ["consumer", "retailer", "wholesaler"]);
    const query = queryInput.parse(req.query);
    const items = await db.message.findMany({
      where: {
        userId: req.actor.id,
        ...(query.search
          ? {
              subject: { contains: query.search, mode: "insensitive" as const },
            }
          : {}),
      },
      include: { manufacturer: { select: { name: true } } },
      ...paging(query.cursor),
    });
    return page(
      items.map(({ createdAt, manufacturer, ...item }) => ({
        ...item,
        date: createdAt.toISOString(),
        manufacturerName: manufacturer.name,
      })),
    );
  });
  app.get(
    "/api/mobile/manufacturers",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["consumer", "retailer", "wholesaler"]);
      const query = queryInput.parse(req.query);
      const rows = await db.manufacturer.findMany({
        where: {
          status: "approved",
          user: { status: "active" },
          ...(query.search
            ? { name: { contains: query.search, mode: "insensitive" as const } }
            : {}),
        },
        select: { id: true, name: true },
        orderBy: { id: "asc" },
        take: 51,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      });
      return page(rows);
    },
  );
  app.get(
    "/api/mobile/notifications",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["consumer", "retailer", "wholesaler"]);
      const query = queryInput.parse(req.query);
      const rows = await db.notification.findMany({
        where: { userId: req.actor.id },
        ...paging(query.cursor),
      });
      return page(
        rows.map(({ createdAt, ...item }) => ({
          ...item,
          date: createdAt.toISOString(),
        })),
      );
    },
  );
}
