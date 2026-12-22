import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate, allow } from "./auth.js";
import { db } from "./db.js";
import { id, text } from "./validation.js";
import { requireValue } from "./security.js";
export async function productRegistrationRoutes(app: FastifyInstance) {
  app.post(
    "/api/admin/products/:id/review",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["admin"]);
      const productId = z.object({ id }).parse(req.params).id;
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
        await tx.$queryRaw`SELECT id FROM "Product" WHERE id=${productId} FOR UPDATE`;
        const product = await tx.product.findUnique({
          where: { id: productId },
          include: { manufacturer: { include: { user: true } } },
        });
        requireValue(product, "Product not found.", 404);
        await tx.$queryRaw`SELECT id FROM "Manufacturer" WHERE id=${product.manufacturerId} FOR SHARE`;
        await tx.$queryRaw`SELECT id FROM "User" WHERE id=${product.manufacturerId} FOR SHARE`;
        const account = await tx.user.findUniqueOrThrow({
          where: { id: product.manufacturerId },
        });
        const company = await tx.manufacturer.findUniqueOrThrow({
          where: { id: product.manufacturerId },
        });
        requireValue(
          company.status === "approved" && account.status === "active",
          "Admin must approve the active manufacturer before reviewing its products.",
          409,
        );
        requireValue(
          product.registrationStatus === "pending",
          "This registration has already been reviewed. Refresh its status.",
          409,
        );
        requireValue(
          product.regulatory.trim(),
          "A product registration number is required.",
        );
        await tx.product.update({
          where: { id: productId },
          data: {
            registrationStatus: input.status,
            registrationReviewedBy: req.actor.id,
            registrationReviewedAt: new Date(),
            registrationReason: input.reason || null,
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: req.actor.id,
            action: "product.registration.review",
            targetId: productId,
            details: {
              ...input,
              regulatory: product.regulatory,
              agency: company.agency,
            },
          },
        });
        await tx.notification.create({
          data: {
            userId: product.manufacturerId,
            title: `Product registration ${input.status === "approved" ? "verified" : "rejected"}`,
            body: `${product.name}: ${input.reason || "Create a batch draft, fund your wallet and submit the paid batch to Admin."}`,
          },
        });
        return { ok: true };
      });
    },
  );
}
