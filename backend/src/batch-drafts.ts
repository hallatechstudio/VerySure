import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate, allow } from "./auth.js";
import { db } from "./db.js";
import { requireValue } from "./security.js";
const params = z.object({ id: z.uuid() });
// Incomplete fields are intentional: eligibility and complete dates are checked on Next.
const data = z
  .object({
    product: z
      .object({
        id: z.string().max(150),
        name: z.string().max(200),
        unit: z.string().max(200),
      })
      .optional(),
    codeLevel: z.enum(["batch", "carton", "unit"]).optional(),
    codeType: z.enum(["qr", "barcode"]).optional(),
    codeFormat: z.string().max(30).optional(),
    source: z.enum(["upload", "values", "generate"]),
    form: z
      .object({
        number: z.string().max(200),
        quantity: z.string().max(20),
        manufactured: z.string().max(10),
        expires: z.string().max(10),
        cartonCount: z.string().max(20).optional(),
        unitsPerCarton: z.string().max(20).optional(),
      })
      .strict(),
    imported: z
      .array(
        z
          .object({
            photoId: z.uuid().optional(),
            value: z.string().max(2048),
            type: z.enum(["qr", "barcode"]).optional(),
            format: z.string().max(30).optional(),
            reference: z
              .object({
                source: z.string().max(20).optional(),
                filename: z.string().max(200).optional(),
              })
              .optional(),
          })
          .strict(),
      )
      .max(100000),
    existingCodes: z.array(z.string().max(2048)).max(100000),
    search: z.string().max(100).optional(),
    rawCodes: z.string().max(11000000).optional(),
  })
  .strict();
export async function batchDraftRoutes(app: FastifyInstance) {
  app.get(
    "/api/manufacturer/batch-drafts",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["manufacturer"]);
      const [items, closed] = await Promise.all([
        db.batchDraft.findMany({
          where: { userId: req.actor.id, batchId: null, deletedAt: null },
          orderBy: { updatedAt: "desc" },
        }),
        db.batchDraft.findMany({
          where: {
            userId: req.actor.id,
            OR: [{ batchId: { not: null } }, { deletedAt: { not: null } }],
          },
          select: { id: true },
        }),
      ]);
      return { items, closedIds: closed.map((item) => item.id) };
    },
  );
  app.patch(
    "/api/manufacturer/batch-drafts/:id",
    { preHandler: authenticate, bodyLimit: 12 * 1024 * 1024 },
    async (req) => {
      allow(req, ["manufacturer"]);
      const { id } = params.parse(req.params);
      const input = data.parse(req.body);
      return db.$transaction(async (tx) => {
        // Serialize saves, deletion and conversion, including the first save.
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))::text AS locked`;
        const previous = await tx.batchDraft.findUnique({ where: { id } });
        requireValue(
          !previous || previous.userId === req.actor.id,
          "Draft not found.",
          404,
        );
        requireValue(
          !previous?.deletedAt,
          "This draft has already been deleted.",
          409,
        );
        // A retry after Next may arrive after conversion. Never overwrite the saved batch.
        if (previous?.batchId) return previous;
        if (input.product)
          requireValue(
            await tx.product.findFirst({
              where: { id: input.product.id, manufacturerId: req.actor.id },
            }),
            "Product not found.",
            404,
          );
        return tx.batchDraft.upsert({
          where: { id },
          create: { id, userId: req.actor.id, data: input },
          update: { data: input },
        });
      });
    },
  );
  app.delete(
    "/api/manufacturer/batch-drafts/:id",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["manufacturer"]);
      const { id } = params.parse(req.params);
      return db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))::text AS locked`;
        const draft = await tx.batchDraft.findFirst({
          where: { id, userId: req.actor.id },
        });
        requireValue(draft && !draft.batchId, "Draft not found.", 404);
        await tx.batchDraft.update({
          where: { id },
          data: { deletedAt: new Date() },
        });
        return { ok: true };
      });
    },
  );
  app.delete(
    "/api/manufacturer/batches/:id/draft",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["manufacturer"]);
      const { id } = params.parse(req.params);
      return db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Batch" WHERE id=${id} FOR UPDATE`;
        const batch = await tx.batch.findFirst({
          where: { id, product: { manufacturerId: req.actor.id } },
        });
        requireValue(batch, "Batch not found.", 404);
        requireValue(
          batch.submissionStatus === "draft" && !batch.paidAt,
          "Only unpaid drafts can be deleted.",
          409,
        );
        await tx.productCode.deleteMany({ where: { batchId: id } });
        await tx.batch.delete({ where: { id } });
        await tx.auditLog.create({
          data: {
            actorId: req.actor.id,
            action: "batch.draft.delete",
            targetId: id,
          },
        });
        return { ok: true };
      });
    },
  );
}
