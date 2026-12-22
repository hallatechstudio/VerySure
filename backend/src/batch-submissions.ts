import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate, allow } from "./auth.js";
import { db } from "./db.js";
import { lockWallets } from "./wallet.js";
import { requireValue } from "./security.js";
import { id, text, date } from "./validation.js";
export async function payAndSubmitBatch(
  userId: string,
  batchId: string,
  submit: boolean,
) {
  return db.$transaction(async (tx) => {
    await lockWallets(tx, [userId]);
    await tx.$queryRaw`SELECT id FROM "Batch" WHERE id=${batchId} FOR UPDATE`;
    const batch = await tx.batch.findFirst({
      where: { id: batchId, product: { manufacturerId: userId } },
      include: {
        product: { include: { manufacturer: { include: { user: true } } } },
      },
    });
    requireValue(batch, "Batch not found.", 404);
    const company = batch.product.manufacturer;
    requireValue(
      company.status === "approved" && company.user.status === "active",
      "An active Admin-approved company is required.",
      403,
    );
    requireValue(
      batch.product.registrationStatus === "approved",
      "Admin must approve this product registration first.",
      409,
    );
    requireValue(
      batch.status === "active",
      "Recalled batches cannot be submitted or activated.",
      409,
    );
    requireValue(
      await tx.certifyingBody.findFirst({
        where: { code: batch.agency, active: true },
      }),
      "The assigned certifying body is inactive.",
      409,
    );
    requireValue(
      batch.submissionStatus === "draft" ||
        batch.approvalStatus === "approved" ||
        (batch.approvalStatus === "pending" && batch.paidAt),
      "This legacy batch requires review before activation.",
      409,
    );
    let chargedKobo = 0;
    if (!batch.paidAt) {
      const debit = await tx.wallet.updateMany({
        where: { userId, balanceKobo: { gte: batch.activationFeeKobo } },
        data: { balanceKobo: { decrement: batch.activationFeeKobo } },
      });
      requireValue(
        debit.count === 1,
        "Insufficient wallet balance. Add money before submitting this batch.",
        402,
      );
      if (batch.activationFeeKobo > 0)
        await tx.walletTransaction.create({
          data: {
            userId,
            type: "charge",
            amountKobo: -batch.activationFeeKobo,
            reference: batch.id,
            note: `QR batch activation: ${batch.number}`,
          },
        });
      await tx.batch.update({
        where: { id: batch.id },
        data: { paidAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          actorId: userId,
          action: "batch.paid",
          targetId: batch.id,
          details: { amountKobo: batch.activationFeeKobo },
        },
      });
      chargedKobo = batch.activationFeeKobo;
    }
    if (submit && batch.submissionStatus === "draft") {
      await tx.batch.update({
        where: { id: batch.id },
        data: {
          submissionStatus: "submitted",
          submittedAt: new Date(),
          approvalStatus: "pending",
          reviewReason: null,
          reviewedBy: null,
          reviewedAt: null,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: userId,
          action: "batch.submit",
          targetId: batch.id,
          details: { paid: true },
        },
      });
      const admins = await tx.user.findMany({
        where: { role: "admin", status: "active" },
        select: { id: true },
      });
      if (admins.length)
        await tx.notification.createMany({
          data: admins.map((admin) => ({
            userId: admin.id,
            title: "Paid batch ready for review",
            body: `${company.name}: ${batch.number}`,
          })),
        });
    }
    return {
      alreadyPaid: !!batch.paidAt,
      chargedKobo,
      submitted: submit,
      approvalStatus:
        submit && batch.submissionStatus === "draft"
          ? "pending"
          : batch.approvalStatus,
    };
  });
}
export async function batchSubmissionRoutes(app: FastifyInstance) {
  app.patch(
    "/api/manufacturer/batches/:id/draft",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["manufacturer"]);
      const batchId = z.object({ id }).parse(req.params).id;
      const input = z
        .object({ number: text(), manufactured: date, expires: date })
        .strict()
        .refine(
          (value) => value.expires > value.manufactured,
          "Expiry must be after manufacture date.",
        )
        .parse(req.body);
      return db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Batch" WHERE id=${batchId} FOR UPDATE`;
        const batch = await tx.batch.findFirst({
          where: { id: batchId, product: { manufacturerId: req.actor.id } },
        });
        requireValue(batch, "Batch not found.", 404);
        requireValue(
          batch.submissionStatus === "draft",
          "Only drafts can be edited. Submitted records are locked.",
          409,
        );
        await tx.batch.update({
          where: { id: batchId },
          data: {
            number: input.number,
            manufactured: new Date(input.manufactured),
            expires: new Date(input.expires),
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: req.actor.id,
            action: "batch.draft.update",
            targetId: batchId,
            details: input,
          },
        });
        return { ok: true };
      });
    },
  );
  app.post(
    "/api/manufacturer/batches/:id/submit",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["manufacturer"]);
      z.object({})
        .strict()
        .parse(req.body || {});
      return payAndSubmitBatch(
        req.actor.id,
        z.object({ id }).parse(req.params).id,
        true,
      );
    },
  );
  app.post(
    "/api/admin/batches/:id/review",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["admin"]);
      const batchId = z.object({ id }).parse(req.params).id;
      const input = z
        .object({
          status: z.enum(["approved", "rejected"]),
          reason: text(2000).optional(),
        })
        .strict()
        .parse(req.body);
      requireValue(
        input.status !== "rejected" || input.reason,
        "Enter a rejection reason.",
      );
      return db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Batch" WHERE id=${batchId} FOR UPDATE`;
        const batch = await tx.batch.findUnique({
          where: { id: batchId },
          include: {
            product: { include: { manufacturer: { include: { user: true } } } },
          },
        });
        requireValue(batch, "Batch not found.", 404);
        requireValue(
          batch.submissionStatus === "submitted" &&
            batch.approvalStatus === "pending",
          "Only submitted batches awaiting review can be reviewed.",
          409,
        );
        requireValue(
          batch.paidAt,
          "The manufacturer must pay before submission.",
          409,
        );
        requireValue(
          batch.product.registrationStatus === "approved" &&
            batch.product.manufacturer.status === "approved" &&
            batch.product.manufacturer.user.status === "active",
          "Company and product approval are required.",
          409,
        );
        requireValue(
          batch.status === "active",
          "A recalled batch cannot be approved.",
          409,
        );
        await tx.batch.update({
          where: { id: batchId },
          data: {
            approvalStatus: input.status,
            reviewReason: input.reason || null,
            reviewedAt: new Date(),
            reviewedBy: req.actor.id,
            ...(input.status === "rejected"
              ? { submissionStatus: "draft" }
              : {}),
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: req.actor.id,
            action: "batch.review",
            targetId: batchId,
            details: { ...input, reviewer: "admin" },
          },
        });
        await tx.notification.create({
          data: {
            userId: batch.product.manufacturerId,
            title: `Batch ${input.status}`,
            body: `${batch.number}: ${input.reason || "Your paid batch is now available for QR verification."}`,
          },
        });
        return { ok: true };
      });
    },
  );
}
