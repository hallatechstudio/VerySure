import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "./db.js";
import { authenticate, allow } from "./auth.js";
import { id } from "./validation.js";
import { productDto } from "./workspace.js";

const queryInput = z.object({
  cursor: id.optional(),
  search: z.string().trim().max(100).default(""),
});
const paging = (cursor?: string) => ({
  orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }],
  take: 51,
  ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
});
const page = <T extends { id: string }>(items: T[], total: number) => ({
  items: items.slice(0, 50),
  total,
  nextCursor: items.length > 50 ? items[49].id : null,
});

export async function partnerRoutes(app: FastifyInstance) {
  app.get(
    "/api/workspace/overview",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["manufacturer", "monitor", "admin"]);
      const owner =
        req.actor.role === "manufacturer" ? req.actor.id : undefined;
      const companyScope = owner
        ? { id: owner }
        : { agency: req.actor.organization || "" };
      const productScope = owner
        ? { manufacturerId: owner }
        : { manufacturer: { agency: req.actor.organization || "" } };
      const batchScope = { product: productScope };
      const [
        products,
        batches,
        pendingProducts,
        pendingBatches,
        approvedBatches,
        recalledBatches,
        pendingCompanies,
        approvedCompanies,
        openReports,
        enquiries,
        scans,
        unread,
        latestBatches,
        latestCompanies,
      ] = await Promise.all([
        db.product.count({ where: productScope }),
        db.batch.count({ where: batchScope }),
        db.product.count({
          where: { ...productScope, registrationStatus: "pending" },
        }),
        db.batch.count({ where: { ...batchScope, approvalStatus: "pending" } }),
        db.batch.count({
          where: { ...batchScope, approvalStatus: "approved" },
        }),
        db.batch.count({ where: { ...batchScope, status: "recalled" } }),
        db.manufacturer.count({
          where: { ...companyScope, status: "pending" },
        }),
        db.manufacturer.count({
          where: { ...companyScope, status: "approved" },
        }),
        owner
          ? Promise.resolve(0)
          : db.report.count({
              where: {
                agency: req.actor.organization || "",
                status: { not: "resolved" },
              },
            }),
        owner
          ? db.message.count({ where: { manufacturerId: owner, reply: null } })
          : Promise.resolve(0),
        db.verification.count({
          where: owner
            ? { product: productScope }
            : { product: productScope, verdict: { not: "GENUINE" } },
        }),
        db.notification.count({ where: { userId: req.actor.id, read: false } }),
        db.batch.findMany({
          where: batchScope,
          orderBy: { createdAt: "desc" },
          take: 5,
          select: {
            id: true,
            number: true,
            approvalStatus: true,
            createdAt: true,
            product: { select: { name: true } },
          },
        }),
        owner
          ? Promise.resolve([])
          : db.manufacturer.findMany({
              where: {
                agency: req.actor.organization || "",
                status: "pending",
              },
              orderBy: { user: { createdAt: "asc" } },
              take: 5,
              select: { id: true, name: true, category: true },
            }),
      ]);
      return {
        counts: {
          products,
          batches,
          pendingProducts,
          pendingBatches,
          approvedBatches,
          recalledBatches,
          pendingCompanies,
          approvedCompanies,
          openReports,
          enquiries,
          scans,
          unread,
        },
        latestBatches,
        latestCompanies,
      };
    },
  );

  app.get(
    "/api/workspace/products",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["manufacturer", "monitor", "admin"]);
      const query = queryInput
        .extend({
          registrationStatus: z
            .enum(["pending", "approved", "rejected"])
            .optional(),
        })
        .parse(req.query);
      const where = {
        ...(query.registrationStatus
          ? { registrationStatus: query.registrationStatus }
          : {}),
        ...(req.actor.role === "manufacturer"
          ? { manufacturerId: req.actor.id }
          : req.actor.role === "admin"
            ? {}
            : { manufacturer: { agency: req.actor.organization || "" } }),
        ...(query.search
          ? { name: { contains: query.search, mode: "insensitive" as const } }
          : {}),
      };
      const [items, total] = await Promise.all([
        db.product.findMany({
          where,
          ...paging(query.cursor),
          include: { _count: { select: { batches: true } } },
        }),
        db.product.count({ where }),
      ]);
      return page(
        items.map((item) => ({
          ...productDto(item),
          batchCount: item._count.batches,
        })),
        total,
      );
    },
  );

  app.get(
    "/api/workspace/batches",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["manufacturer", "monitor", "admin"]);
      const query = queryInput
        .extend({
          status: z.enum(["pending", "approved", "rejected"]).optional(),
        })
        .parse(req.query);
      const where = {
        product:
          req.actor.role === "manufacturer"
            ? { manufacturerId: req.actor.id }
            : req.actor.role === "admin"
              ? {}
              : { manufacturer: { agency: req.actor.organization || "" } },
        ...(req.actor.role === "manufacturer"
          ? {}
          : { submissionStatus: "submitted" }),
        ...(query.status ? { approvalStatus: query.status } : {}),
        ...(query.search
          ? {
              OR: [
                {
                  number: {
                    contains: query.search,
                    mode: "insensitive" as const,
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
        db.batch.findMany({
          where,
          ...paging(query.cursor),
          include: {
            product: { include: { manufacturer: { select: { name: true } } } },
            _count: {
              select: { codes: { where: { type: { in: ["qr", "barcode"] } } } },
            },
          },
        }),
        db.batch.count({ where }),
      ]);
      return page(
        items.map(
          ({ product, _count, manufactured, expires, paidAt, ...item }) => ({
            ...item,
            ...(req.actor.role === "monitor"
              ? {
                  activationFeeKobo: undefined,
                  paidAt: undefined,
                  cartonCount: undefined,
                  unitsPerCarton: undefined,
                  unitCount: undefined,
                }
              : {}),
            manufactured: manufactured.toISOString().slice(0, 10),
            expires: expires.toISOString().slice(0, 10),
            paidAt:
              req.actor.role === "monitor" ? undefined : paidAt?.toISOString(),
            codeCount: _count.codes,
            qrCount: _count.codes,
            product: productDto(product),
            companyName: product.manufacturer.name,
          }),
        ),
        total,
      );
    },
  );

  app.get(
    "/api/manufacturer/messages",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["manufacturer"]);
      const query = queryInput
        .extend({ status: z.enum(["unanswered", "replied"]).optional() })
        .parse(req.query);
      const where = {
        manufacturerId: req.actor.id,
        ...(query.status
          ? { reply: query.status === "unanswered" ? null : { not: null } }
          : {}),
        ...(query.search
          ? {
              OR: ["subject", "body"].map((field) => ({
                [field]: {
                  contains: query.search,
                  mode: "insensitive" as const,
                },
              })),
            }
          : {}),
      };
      const [items, total] = await Promise.all([
        db.message.findMany({
          where,
          ...paging(query.cursor),
          include: { user: { select: { name: true } } },
        }),
        db.message.count({ where }),
      ]);
      return page(items, total);
    },
  );
}
