import { retailEquivalent } from "./product-codes.js";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "./db.js";
import { authenticate, allow } from "./auth.js";
import { id } from "./validation.js";
import { photoUrl, verificationDto } from "./state.js";

const page = z.object({
  cursor: id.optional(),
  search: z.string().trim().max(100).default(""),
});
const pagination = (cursor?: string) => ({
  orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }],
  take: 51,
  ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
});
const result = <T extends { id: string }>(items: T[], total: number) => ({
  items: items.slice(0, 50),
  total,
  nextCursor: items.length > 50 ? items[49].id : null,
});

export async function adminRoutes(app: FastifyInstance) {
  app.get("/api/admin/overview", { preHandler: authenticate }, async (req) => {
    allow(req, ["admin"]);
    const [
      users,
      activeUsers,
      officers,
      manufacturers,
      pendingCompanies,
      approvedCompanies,
      products,
      batches,
      pendingBatches,
      scans,
      reports,
      openReports,
      audit,
      latestCompanies,
      latestReports,
    ] = await Promise.all([
      db.user.count(),
      db.user.count({ where: { status: "active" } }),
      db.user.count({
        where: { role: "monitor", status: "active" },
      }),
      db.manufacturer.count(),
      db.manufacturer.count({ where: { status: "pending" } }),
      db.manufacturer.count({ where: { status: "approved" } }),
      db.product.count(),
      db.batch.count(),
      db.batch.count({ where: { approvalStatus: "pending" } }),
      db.verification.count(),
      db.report.count(),
      db.report.count({ where: { status: { not: "resolved" } } }),
      db.auditLog.findMany({
        include: { actor: { select: { name: true } } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 6,
      }),
      db.manufacturer.findMany({
        where: { status: "pending" },
        select: { id: true, name: true, category: true },
        orderBy: { user: { createdAt: "desc" } },
        take: 5,
      }),
      db.report.findMany({
        where: { status: { not: "resolved" } },
        select: { id: true, product: true, status: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
    ]);
    return {
      counts: {
        users,
        activeUsers,
        officers,
        manufacturers,
        pendingCompanies,
        approvedCompanies,
        products,
        batches,
        pendingBatches,
        scans,
        reports,
        openReports,
      },
      audit,
      latestCompanies,
      latestReports,
    };
  });

  for (const surface of ["admin", "monitor"] as const)
    app.get(
      `/api/${surface}/manufacturers`,
      { preHandler: authenticate },
      async (req) => {
        allow(req, [surface]);
        const query = page
          .extend({
            status: z.enum(["pending", "approved", "rejected"]).optional(),
          })
          .parse(req.query);
        const where = {
          ...(surface === "monitor"
            ? { agency: req.actor.organization || "" }
            : {}),
          ...(query.status ? { status: query.status } : {}),
          ...(query.search
            ? {
                OR: ["name", "rc"].map((field) => ({
                  [field]: {
                    contains: query.search,
                    mode: "insensitive" as const,
                  },
                })),
              }
            : {}),
        };
        const [items, total] = await Promise.all([
          db.manufacturer.findMany({
            where,
            include: {
              user: {
                select: {
                  name: true,
                  email: true,
                  phone: true,
                  status: true,
                  createdAt: true,
                  address: true,
                },
              },
              _count: { select: { products: true } },
            },
            orderBy: { id: "asc" },
            take: 51,
            ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
          }),
          db.manufacturer.count({ where }),
        ]);
        return result(
          items.map(({ documentPhotoIds, ...item }) => ({
            ...item,
            documents:
              req.actor.role === "admin" ? documentPhotoIds.map(photoUrl) : [],
          })),
          total,
        );
      },
    );

  for (const surface of ["admin", "monitor"] as const)
    app.get(
      `/api/${surface}/verifications`,
      { preHandler: authenticate },
      async (req) => {
        allow(req, ["admin"]);
        const query = page
          .extend({
            verdict: z.enum(["GENUINE", "FAKE", "UNKNOWN", "UNCONFIRMED"]).optional(),
          })
          .parse(req.query);
        const where = {
          ...(surface === "monitor"
            ? {
                product: {
                  manufacturer: { agency: req.actor.organization || "" },
                },
              }
            : {}),
          ...(query.verdict ? { verdict: query.verdict === "UNCONFIRMED" ? { in: ["FAKE", "UNKNOWN"] as ("FAKE" | "UNKNOWN")[] } : query.verdict } : {}),
          ...(query.search
            ? {
                OR: [
                  {
                    code: {
                      contains: query.search,
                      mode: "insensitive" as const,
                    },
                  },
                  {
                    user: {
                      name: {
                        contains: query.search,
                        mode: "insensitive" as const,
                      },
                    },
                  },
                  {
                    product: {
                      name: {
                        contains: query.search,
                        mode: "insensitive" as const,
                      },
                    },
                  },
                ],
              }
            : {}),
        };
        const [items, total] = await Promise.all([
          db.verification.findMany({
            where,
            ...pagination(query.cursor),
            include: {
              user: { select: { name: true, role: true } },
              product: { select: { name: true } },
              batch: { select: { number: true } },
            },
          }),
          db.verification.count({ where }),
        ]);
        return result(
          items.map((item) => ({ ...verificationDto(item), id: item.id })),
          total,
        );
      },
    );

  for (const surface of ["admin", "monitor"] as const)
    app.get(
      `/api/${surface}/reports`,
      { preHandler: authenticate },
      async (req) => {
        allow(req, [surface]);
        const query = page
          .extend({
            status: z.enum(["open", "investigating", "resolved"]).optional(),
          })
          .parse(req.query);
        const where = {
          ...(surface === "monitor"
            ? { agency: req.actor.organization || "" }
            : {}),
          ...(query.status ? { status: query.status } : {}),
          ...(query.search
            ? {
                OR: [
                  {
                    product: {
                      contains: query.search,
                      mode: "insensitive" as const,
                    },
                  },
                  {
                    code: {
                      contains: query.search,
                      mode: "insensitive" as const,
                    },
                  },
                  {
                    user: {
                      name: {
                        contains: query.search,
                        mode: "insensitive" as const,
                      },
                    },
                  },
                ],
              }
            : {}),
        };
        const [items, total] = await Promise.all([
          db.report.findMany({
            where,
            ...pagination(query.cursor),
            include: { user: { select: { name: true, email: true } } },
          }),
          db.report.count({ where }),
        ]);
        const linkedCodes = await db.productCode.findMany({
          where: {
            value: {
              in: items
                .flatMap((item) =>
                  /^VS-[A-Z0-9-]+$/i.test(item.code)
                    ? [item.code, item.code.toUpperCase()]
                    : retailEquivalent(item.code)
                      ? [item.code, retailEquivalent(item.code)!]
                      : [item.code],
                )
                .filter(Boolean),
            },
            ...(surface === "monitor"
              ? { batch: { agency: req.actor.organization || "" } }
              : {}),
          },
          select: {
            value: true,
            type: true,
            format: true,
            batch: {
              select: {
                number: true,
                agency: true,
                product: {
                  select: {
                    name: true,
                    regulatory: true,
                    manufacturer: { select: { name: true } },
                  },
                },
              },
            },
          },
        });
        const registrationByCode = new Map(
          linkedCodes.map((code) => [
            code.value,
            {
              number: code.batch.product.regulatory,
              agency: code.batch.agency,
              productName: code.batch.product.name,
              manufacturer: code.batch.product.manufacturer.name,
              batchNumber: code.batch.number,
            },
          ]),
        );
        for (const code of linkedCodes) {
          const alias = retailEquivalent(code.value);
          if (
            alias &&
            code.type === "barcode" &&
            ["upca", "ean13"].includes(code.format) &&
            !registrationByCode.has(alias)
          )
            registrationByCode.set(alias, registrationByCode.get(code.value)!);
        }
        return result(
          items.map(({ createdAt, photoId, latitude, longitude, ...item }) => ({
            registration:
              registrationByCode.get(item.code) ??
              (/^VS-[A-Z0-9-]+$/i.test(item.code)
                ? registrationByCode.get(item.code.toUpperCase())
                : undefined),
            ...item,
            ...(surface === "monitor"
              ? { user: { name: "Customer", email: "" } }
              : {}),
            date: createdAt.toISOString(),
            photo: photoId ? photoUrl(photoId) : undefined,
            location:
              latitude !== null && longitude !== null
                ? { latitude, longitude }
                : undefined,
          })),
          total,
        );
      },
    );

  app.get("/api/admin/adverts", { preHandler: authenticate }, async (req) => {
    allow(req, ["admin"]);
    const query = page
      .extend({ status: z.enum(["active", "inactive"]).optional() })
      .parse(req.query);
    const where = {
      ...(query.status ? { active: query.status === "active" } : {}),
      ...(query.search
        ? { title: { contains: query.search, mode: "insensitive" as const } }
        : {}),
    };
    const [items, total] = await Promise.all([
      db.advert.findMany({ where, ...pagination(query.cursor) }),
      db.advert.count({ where }),
    ]);
    return result(
      items.map((item) => ({
        ...item,
        photo: item.photoId ? photoUrl(item.photoId) : undefined,
      })),
      total,
    );
  });
}
