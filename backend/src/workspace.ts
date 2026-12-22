import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { db, type Tx } from "./db.js";
import { authenticate, allow } from "./auth.js";
import { requireValue } from "./security.js";
import { text, id } from "./validation.js";
import { photoUrl } from "./state.js";
import type { Product } from "./generated/prisma/client.js";

const photoIds = z
  .array(z.uuid())
  .max(6)
  .refine((v) => new Set(v).size === v.length, "Choose distinct pictures.");
const positiveDecimal = z
  .string()
  .trim()
  .regex(/^\d{1,8}(\.\d{1,6})?$/)
  .refine((v) => Number(v) > 0, "Enter a positive quantity.");
export const productInput = z
  .object({
    name: text(),
    category: text(),
    description: z.string().trim().max(5000).default(""),
    unit: text(),
    regulatory: text(),
    sizeValue: positiveDecimal.optional().default("1"),
    sizeUnit: z.enum(["ml", "cl", "l", "g", "kg", "units"]).default("units"),
    country: z.string().trim().max(100).default(""),
    ingredients: z
      .array(
        z
          .object({ name: text(), quantity: positiveDecimal, unit: text(30) })
          .strict(),
      )
      .max(100)
      .default([]),
    allergens: z.string().trim().max(2000).default(""),
    specialChemicals: z.string().trim().max(2000).default(""),
    referencePhotoIds: photoIds.default([]),
  })
  .strict();

export async function ownPhotos(tx: Tx, userId: string, ids: string[]) {
  requireValue(
    (await tx.photo.count({
      where: { id: { in: ids }, userId, qrValue: null, kind: "image" },
    })) === ids.length,
    "Choose reference pictures uploaded by your account.",
    400,
  );
}
export function productDto(product: Product) {
  return {
    id: product.id,
    manufacturerId: product.manufacturerId,
    name: product.name,
    category: product.category,
    description: product.description,
    unit: product.unit,
    regulatory: product.regulatory,
    registrationStatus: product.registrationStatus,
    registrationReviewedAt: product.registrationReviewedAt?.toISOString(),
    registrationReason: product.registrationReason,
    sizeValue: product.sizeValue,
    sizeUnit: product.sizeUnit,
    country: product.country,
    ingredients: product.ingredients,
    allergens: product.allergens,
    specialChemicals: product.specialChemicals,
    referencePhotoIds: product.referencePhotoIds,
    referencePhotos: product.referencePhotoIds.map(photoUrl),
  };
}

export async function workspaceRoutes(app: FastifyInstance) {
  app.get("/api/photos/:id/link", { preHandler: authenticate }, async (req) => {
    const { id } = z.object({ id: z.uuid() }).parse(req.params);
    const own = await db.photo.findFirst({
      where: { id, userId: req.actor.id },
    });
    const document = await db.photo.findFirst({
      where: { id, kind: "document" },
      select: { userId: true },
    });
    requireValue(
      !document ||
        document.userId === req.actor.id ||
        req.actor.role === "admin",
      "Document not found.",
      404,
    );
    const companyDocument = await db.manufacturer.findFirst({ where: { documentPhotoIds: { has: id } }, select: { id: true } });
    requireValue(!companyDocument || companyDocument.id === req.actor.id || req.actor.role === "admin", "Document not found.", 404);
    const oversight = ["admin", "monitor"].includes(req.actor.role);
    // Company registration documents stay private even if an image was also
    // attached to a product record. Buyers cannot renew document links.
    const privateDocument =
      !own &&
      req.actor.role !== "admin" &&
      (await db.manufacturer.findFirst({
        where: {
          documentPhotoIds: { has: id },
          ...(req.actor.role === "monitor"
            ? { agency: { not: req.actor.organization || "" } }
            : {}),
        },
        select: { id: true },
      }));
    const productAccess = own
      ? true
      : !privateDocument &&
        (await db.product.findFirst({
          where: {
            referencePhotoIds: { has: id },
            ...(oversight
              ? req.actor.role === "monitor"
                ? { manufacturer: { agency: req.actor.organization || "" } }
                : {}
              : { verifications: { some: { userId: req.actor.id } } }),
          },
          select: { id: true },
        }));
    const reportAccess =
      own || productAccess
        ? true
        : await db.report.findFirst({
            where: {
              photoId: id,
              ...(oversight
                ? req.actor.role === "monitor"
                  ? { agency: req.actor.organization || "" }
                  : {}
                : { userId: req.actor.id }),
            },
            select: { id: true },
          });
    const companyAccess =
      own || productAccess || reportAccess
        ? true
        : oversight &&
          (await db.manufacturer.findFirst({
            where: {
              documentPhotoIds: { has: id },
              ...(req.actor.role === "monitor"
                ? { agency: req.actor.organization || "" }
                : {}),
            },
            select: { id: true },
          }));
    const advertAccess =
      own || productAccess || reportAccess || companyAccess
        ? true
        : await db.advert.findFirst({
            where: {
              photoId: id,
              ...(req.actor.role === "admin" ? {} : { active: true }),
            },
            select: { id: true },
          });
    requireValue(
      own || productAccess || reportAccess || companyAccess || advertAccess,
      "Picture not found.",
      404,
    );
    return { url: photoUrl(id) };
  });
  for (const method of ["PATCH", "DELETE"] as const)
    app.route({
      method,
      url: "/api/products/:id",
      preHandler: authenticate,
      handler: async (req) => {
        allow(req, ["manufacturer"]);
        // IDs in existing imported records are not necessarily UUIDs.
        const { id: targetId } = z.object({ id }).parse(req.params);
        const input =
          method === "PATCH" ? productInput.parse(req.body) : undefined;
        return db.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM "Product" WHERE id=${targetId} FOR UPDATE`;
          const product = await tx.product.findFirst({
            where: { id: targetId, manufacturerId: req.actor.id },
          });
          requireValue(product, "Product not found.", 404);
          const company = await tx.manufacturer.findUnique({
            where: { id: req.actor.id },
          });
          requireValue(
            company?.status === "approved",
            "Manufacturer approval is required.",
            403,
          );
          requireValue(
            (await tx.batch.count({ where: { productId: targetId } })) === 0 &&
              (await tx.verification.count({
                where: { productId: targetId },
              })) === 0,
            "This product already has batch or scan records. Register a new product version to preserve approved information.",
            409,
          );
          if (input) await ownPhotos(tx, req.actor.id, input.referencePhotoIds);
          if (input)
            await tx.product.update({
              where: { id: targetId },
              data: {
                ...input,
                registrationStatus: "pending",
                registrationReviewedBy: null,
                registrationReviewedAt: null,
                registrationReason: null,
              },
            });
          else await tx.product.delete({ where: { id: targetId } });
          if (input) {
            const officers = await tx.user.findMany({
              where: {
                role: "admin",
                status: "active",
              },
              select: { id: true },
            });
            if (officers.length)
              await tx.notification.createMany({
                data: officers.map((officer) => ({
                  userId: officer.id,
                  title: "Product registration resubmitted",
                  body: `${input.name}: ${input.regulatory}`,
                })),
              });
          }
          await tx.auditLog.create({
            data: {
              actorId: req.actor.id,
              action: input ? "product.update" : "product.delete",
              targetId,
            },
          });
          return { ok: true };
        });
      },
    });

  app.post(
    "/api/manufacturer/application",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["manufacturer"]);
      const input = z
        .object({
          name: text(),
          rc: text(),
          category: text(),
          documentPhotoIds: photoIds.default([]),
        })
        .strict()
        .parse(req.body);
      return db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Manufacturer" WHERE id=${req.actor.id} FOR UPDATE`;
        const current = await tx.manufacturer.findUniqueOrThrow({
          where: { id: req.actor.id },
        });
        requireValue(
          current.status !== "approved",
          "An approved company cannot be changed through resubmission.",
          409,
        );
        requireValue(
          (await tx.photo.count({
            where: {
              id: { in: input.documentPhotoIds },
              userId: req.actor.id,
              qrValue: null,
            },
          })) === input.documentPhotoIds.length,
          "Choose documents uploaded by your account.",
        );
        await tx.manufacturer.update({
          where: { id: current.id },
          data: {
            ...input,
            status: "pending",
            reason: null,
            approval: null,
            approvedAt: null,
            approvedBy: null,
          },
        });
        await tx.user.update({
          where: { id: current.id },
          data: { company: input.name },
        });
        const officers = await tx.user.findMany({
          where: {
            role: "admin",
            status: "active",
          },
          select: { id: true },
        });
        if (officers.length)
          await tx.notification.createMany({
            data: officers.map((officer) => ({
              userId: officer.id,
              title: "Company application ready for Admin review",
              body: `${input.name} submitted company information for review.`,
            })),
          });
        await tx.auditLog.create({
          data: {
            actorId: req.actor.id,
            action: "manufacturer.resubmit",
            targetId: current.id,
          },
        });
        return { ok: true };
      });
    },
  );

  app.get(
    "/api/reports/:id/history",
    { preHandler: authenticate },
    async (req) => {
      const { id: reportId } = z.object({ id }).parse(req.params);
      const report = await db.report.findUnique({ where: { id: reportId } });
      const oversight = req.actor.role === "admin";
      requireValue(
        report &&
          (req.actor.role === "admin" ||
            (req.actor.role === "monitor" &&
              report.agency === req.actor.organization) ||
            report.userId === req.actor.id),
        "Report not found.",
        404,
      );
      const items = await db.reportUpdate.findMany({
        where: { reportId },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: 500,
      });
      return {
        items: items.map((item) =>
          oversight
            ? item
            : { id: item.id, status: item.status, createdAt: item.createdAt },
        ),
      };
    },
  );

  app.get("/api/admin/audit", { preHandler: authenticate }, async (req) => {
    allow(req, ["admin"]);
    const query = z
      .object({
        cursor: z.uuid().optional(),
        search: z.string().trim().max(100).default(""),
      })
      .parse(req.query);
    const items = await db.auditLog.findMany({
      where: query.search
        ? {
            OR: ["action", "targetId", "actorId"].map((field) => ({
              [field]: { contains: query.search, mode: "insensitive" },
            })),
          }
        : {},
      include: { actor: { select: { name: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 51,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    return {
      items: items.slice(0, 50),
      nextCursor: items.length > 50 ? items[49].id : null,
    };
  });

  app.get(
    "/api/reports/assignees",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["admin", "monitor"]);
      return {
        items: await db.user.findMany({
          where: {
            status: "active",
            OR: [
              { role: "admin" },
              {
                role: "monitor",
                ...(req.actor.role === "monitor"
                  ? { organization: req.actor.organization }
                  : {}),
              },
            ],
          },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
          take: 500,
        }),
      };
    },
  );

  app.get("/api/admin/users", { preHandler: authenticate }, async (req) => {
    allow(req, ["admin"]);
    const query = z
      .object({
        cursor: z
          .string()
          .regex(/^\d{6}$/)
          .optional(),
        search: z.string().trim().max(100).default(""),
        role: z
          .enum([
            "consumer",
            "retailer",
            "wholesaler",
            "manufacturer",
            "monitor",
            "admin",
          ])
          .optional(),
        status: z.enum(["active", "suspended"]).optional(),
        organization: z.string().max(30).optional(),
      })
      .parse(req.query);
    const where = {
      AND: [
        {
          OR: [
            { role: { not: "monitor" as const } },
            {
              role: "monitor" as const,
              organization: {
                in: (
                  await db.certifyingBody.findMany({ select: { code: true } })
                ).map((body) => body.code),
              },
            },
          ],
        },
      ],
      ...(query.role ? { role: query.role } : {}),
      ...(query.organization ? { organization: query.organization } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: ["name", "email", "id"].map((field) => ({
              [field]: { contains: query.search, mode: "insensitive" as const },
            })),
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      db.user.findMany({
        where,
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          address: true,
          role: true,
          status: true,
          createdAt: true,
          mustChangePassword: true,
          isSuperAdmin: true,
          organization: true,
        },
        orderBy: { id: "asc" },
        take: 51,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      }),
      db.user.count({ where }),
    ]);
    return {
      items: items.slice(0, 50),
      nextCursor: items.length > 50 ? items[49].id : null,
      total,
    };
  });

  app.get("/api/analytics", { preHandler: authenticate }, async (req) => {
    allow(req, ["admin", "manufacturer"]);
    const { days } = z
      .object({ days: z.coerce.number().int().min(1).max(90).default(30) })
      .parse(req.query);
    const since = new Date();
    since.setUTCHours(0, 0, 0, 0);
    since.setUTCDate(since.getUTCDate() - days + 1);
    const owner = req.actor.role === "manufacturer" ? req.actor.id : undefined;
    const agency =
      req.actor.role === "monitor" ? req.actor.organization || "" : undefined;
    const productScope = owner
      ? { manufacturerId: owner }
      : agency
        ? { manufacturer: { agency } }
        : {};
    const scope = owner || agency ? { product: productScope } : {};
    const where = { ...scope, createdAt: { gte: since } };
    const [verdicts, locations, products, batches, reports, enquiries, daily] =
      await Promise.all([
        db.verification.groupBy({ by: ["verdict"], where, _count: true }),
        db.verification.count({
          where: {
            ...where,
            latitude: { not: null },
            longitude: { not: null },
          },
        }),
        db.product.count({ where: productScope }),
        db.batch.groupBy({
          by: ["approvalStatus"],
          where: { product: productScope },
          _count: true,
        }),
        owner
          ? Promise.resolve([])
          : db.report.groupBy({
              by: ["status"],
              where: {
                createdAt: { gte: since },
                ...(agency ? { agency } : {}),
              },
              _count: true,
            }),
        owner
          ? db.message.count({
              where: { manufacturerId: owner, createdAt: { gte: since } },
            })
          : Promise.resolve(0),
        // Counts are aggregated in PostgreSQL; do not truncate to the dashboard snapshot.
        owner
          ? db.$queryRaw<
              { day: string; count: bigint }[]
            >`SELECT to_char(v."createdAt", 'YYYY-MM-DD') AS day, count(*) AS count FROM "Verification" v JOIN "Product" p ON p.id=v."productId" WHERE p."manufacturerId"=${owner} AND v."createdAt">=${since} GROUP BY day ORDER BY day`
          : agency
            ? db.$queryRaw<
                { day: string; count: bigint }[]
              >`SELECT to_char(v."createdAt", 'YYYY-MM-DD') AS day, count(*) AS count FROM "Verification" v JOIN "Product" p ON p.id=v."productId" JOIN "Manufacturer" m ON m.id=p."manufacturerId" WHERE m.agency=${agency} AND v."createdAt">=${since} GROUP BY day ORDER BY day`
            : db.$queryRaw<
                { day: string; count: bigint }[]
              >`SELECT to_char("createdAt", 'YYYY-MM-DD') AS day, count(*) AS count FROM "Verification" WHERE "createdAt">=${since} GROUP BY day ORDER BY day`,
      ]);
    const productVerdicts = await db.verification.groupBy({
      by: ["productId", "verdict"],
      where,
      _count: true,
    });
    const perProduct = new Map<string, { scans: number; suspicious: number }>();
    for (const row of productVerdicts) {
      if (!row.productId) continue;
      const entry = perProduct.get(row.productId) ?? {
        scans: 0,
        suspicious: 0,
      };
      entry.scans += row._count;
      if (row.verdict !== "GENUINE") entry.suspicious += row._count;
      perProduct.set(row.productId, entry);
    }
    const ranked = [...perProduct.entries()].sort(
      (a, b) => b[1].scans - a[1].scans,
    );
    const rankedTop = ranked.slice(0, 8);
    const rankedSuspicious = ranked
      .filter(([, entry]) => entry.suspicious > 0)
      .sort((a, b) => b[1].suspicious - a[1].suspicious)
      .slice(0, 5);
    const namedIds = [
      ...new Set([...rankedTop, ...rankedSuspicious].map(([id]) => id)),
    ];
    const named = namedIds.length
      ? await db.product.findMany({
          where: { id: { in: namedIds } },
          select: { id: true, name: true },
        })
      : [];
    const nameById = new Map(named.map((item) => [item.id, item.name]));
    const areas = (
      owner
        ? await db.$queryRaw<{ lat: number; lon: number; count: bigint }[]>`
            SELECT round(v."latitude"::numeric, 1)::float8 AS lat, round(v."longitude"::numeric, 1)::float8 AS lon, count(*) AS count
            FROM "Verification" v JOIN "Product" p ON p.id=v."productId"
            WHERE p."manufacturerId"=${owner} AND v."createdAt">=${since} AND v."latitude" IS NOT NULL AND v."longitude" IS NOT NULL
            GROUP BY lat, lon ORDER BY count DESC LIMIT 8`
        : agency
          ? await db.$queryRaw<{ lat: number; lon: number; count: bigint }[]>`
              SELECT round(v."latitude"::numeric, 1)::float8 AS lat, round(v."longitude"::numeric, 1)::float8 AS lon, count(*) AS count
              FROM "Verification" v JOIN "Product" p ON p.id=v."productId" JOIN "Manufacturer" m ON m.id=p."manufacturerId"
              WHERE m.agency=${agency} AND v."createdAt">=${since} AND v."latitude" IS NOT NULL AND v."longitude" IS NOT NULL
              GROUP BY lat, lon ORDER BY count DESC LIMIT 8`
          : await db.$queryRaw<{ lat: number; lon: number; count: bigint }[]>`
              SELECT round("latitude"::numeric, 1)::float8 AS lat, round("longitude"::numeric, 1)::float8 AS lon, count(*) AS count
              FROM "Verification"
              WHERE "createdAt">=${since} AND "latitude" IS NOT NULL AND "longitude" IS NOT NULL
              GROUP BY lat, lon ORDER BY count DESC LIMIT 8`
    ).map((row) => ({
      label: `${Number(row.lat).toFixed(1)}, ${Number(row.lon).toFixed(1)}`,
      scans: Number(row.count),
    }));
    const [recentSuspicious, blockedCodes, recalledBatches] = await Promise.all(
      [
        db.verification.findMany({
          where: { ...where, verdict: { not: "GENUINE" } },
          select: {
            id: true,
            code: true,
            verdict: true,
            reason: true,
            createdAt: true,
            product: { select: { name: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 10,
        }),
        db.productCode.count({
          where: { blocked: true, batch: { product: productScope } },
        }),
        db.batch.count({
          where: { status: "recalled", product: productScope },
        }),
      ],
    );
    return {
      days,
      since: since.toISOString(),
      scope: owner ? "Your company" : agency || "Platform",
      products,
      enquiries,
      locations,
      scans: verdicts.reduce((sum, v) => sum + v._count, 0),
      verdicts,
      batches,
      reports,
      daily: daily.map((row) => ({ day: row.day, count: Number(row.count) })),
      topProducts: rankedTop.map(([productId, entry]) => ({
        productId,
        name: nameById.get(productId) ?? "Product",
        scans: entry.scans,
        genuine: entry.scans - entry.suspicious,
        suspicious: entry.suspicious,
      })),
      areas,
      suspicious: {
        total: verdicts
          .filter((item) => item.verdict !== "GENUINE")
          .reduce((sum, item) => sum + item._count, 0),
        blockedCodes,
        recalledBatches,
        byProduct: rankedSuspicious.map(([productId, entry]) => ({
          productId,
          name: nameById.get(productId) ?? "Product",
          count: entry.suspicious,
        })),
        recent: recentSuspicious.map((item) => ({
          id: item.id,
          code: item.code,
          verdict: item.verdict,
          reason: item.reason,
          product: item.product?.name ?? null,
          at: item.createdAt.toISOString(),
        })),
      },
    };
  });
}
