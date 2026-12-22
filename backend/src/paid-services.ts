import { matchAllergens, normalizeAllergies } from "./allergens.js";
import { canonicalCodeValue } from "./product-codes.js";
import { randomUUID, createHash } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate, allow } from "./auth.js";
import { config } from "./config.js";
import { qrValue, key } from "./validation.js";
import type { Prisma } from "./generated/prisma/client.js";
import { db } from "./db.js";
import { ApiError, requireValue } from "./security.js";
import {
  initializePaystack,
  verifyPaystack,
  type PaystackTransaction,
} from "./paystack.js";

const FREE_CHECK_LIMIT = 3;
const trialStatus = (used: number) => ({
  limit: FREE_CHECK_LIMIT,
  used,
  remaining: Math.max(0, FREE_CHECK_LIMIT - used),
});

export async function settleServiceOrder(
  id: string,
  checked: PaystackTransaction,
) {
  requireValue(
    checked.status === "success",
    "Payment is not yet successful.",
    409,
  );
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "ServiceOrder" WHERE id = ${id} FOR UPDATE`;
    requireValue(rows.length, "Subscription payment not found.", 404);
    const order = await tx.serviceOrder.findUniqueOrThrow({ where: { id } });
    requireValue(
      checked.reference === id &&
        checked.currency === "NGN" &&
        checked.amount === order.amountKobo &&
        checked.domain ===
          (config.PAYSTACK_SECRET_KEY?.startsWith("sk_live_")
            ? "live"
            : "test"),
      "Subscription payment does not match.",
      409,
    );
    // Lock the account as well so two distinct payments cannot overwrite an extension.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${order.userId} FOR UPDATE`;
    if (order.status === "settled") return { status: "settled" };
    const current = await tx.serviceMembership.findUnique({
      where: { userId: order.userId },
    });
    const now = new Date();
    const base = current && current.expiresAt > now ? current.expiresAt : now;
    const expiresAt = new Date(base);
    // Calendar month, clamped to the last day of the destination month.
    const day = expiresAt.getUTCDate();
    expiresAt.setUTCDate(1);
    expiresAt.setUTCMonth(expiresAt.getUTCMonth() + 1);
    const last = new Date(
      Date.UTC(expiresAt.getUTCFullYear(), expiresAt.getUTCMonth() + 1, 0),
    ).getUTCDate();
    expiresAt.setUTCDate(Math.min(day, last));
    await tx.serviceMembership.upsert({
      where: { userId: order.userId },
      create: { userId: order.userId, expiresAt },
      update: { expiresAt },
    });
    await tx.serviceOrder.update({
      where: { id },
      data: { status: "settled", settledAt: now },
    });
    return { status: "settled" };
  });
}
async function checkOrder(id: string, userId?: string) {
  const order = await db.serviceOrder.findFirst({
    where: { id, ...(userId ? { userId } : {}) },
  });
  requireValue(order, "Subscription payment not found.", 404);
  if (order.status === "settled") return { status: "settled" };
  const checked = await verifyPaystack(id);
  if (checked.status !== "success") return { status: checked.status };
  return settleServiceOrder(id, checked);
}
export async function paidServiceRoutes(app: FastifyInstance) {
  // Allergy preferences are private health information: return only to their owner,
  // never through shared account lists, analytics, reports or exports.
  app.get(
    "/api/allergy-preferences",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["consumer", "retailer"]);
      return db.user.findUniqueOrThrow({
        where: { id: req.actor.id },
        select: { allergies: true },
      });
    },
  );
  app.put(
    "/api/allergy-preferences",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["consumer", "retailer"]);
      const input = z
        .object({
          allergies: z.array(z.string().trim().min(1).max(80)).max(30),
        })
        .strict()
        .parse(req.body);
      const allergies = normalizeAllergies(input.allergies);
      requireValue(
        allergies.every((value) => /[\p{L}\p{N}]/u.test(value)),
        "Enter an allergy name.",
      );
      return db.user.update({
        where: { id: req.actor.id },
        data: { allergies },
        select: { allergies: true },
      });
    },
  );

  app.get(
    "/api/services/catalog",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["consumer", "retailer"]);
      const account = await db.user.findUniqueOrThrow({
        where: { id: req.actor.id },
        select: { serviceTrialUsed: true },
      });
      const membership = await db.serviceMembership.findUnique({
        where: { userId: req.actor.id },
      });
      const pending = await db.serviceOrder.findFirst({
        where: {
          userId: req.actor.id,
          status: "pending",
          checkoutUrl: { not: null },
        },
        orderBy: { createdAt: "desc" },
        select: { id: true, checkoutUrl: true },
      });
      return {
        scanningIsFree: true,
        trial: trialStatus(account.serviceTrialUsed),
        billingModel: "subscription",
        paymentMode: config.PAYSTACK_SECRET_KEY?.startsWith("sk_live_")
          ? "live"
          : "test",
        membership: {
          active: !!membership && membership.expiresAt > new Date(),
          expiresAt: membership?.expiresAt,
        },
        pending,
        subscription: {
          id: "customer-plus-monthly",
          name: "Verysure Plus",
          amountKobo: config.CUSTOMER_SUBSCRIPTION_PRICE_KOBO,
          currency: "NGN",
          interval: "month",
          available: config.PAYMENT_PROVIDER === "paystack",
          includes: ["allergen-alerts"],
        },
        services: [
          {
            id: "allergen-alerts",
            name: "Allergen and ingredient checks",
            description:
              "Check a registered product against the allergens or ingredients you enter.",
            available: true,
            priceKobo: null,
          },
          {
            id: "label-comparison",
            name: "Product label comparison",
            description:
              "Automated photo comparison is still in development and is not included in checkout yet.",
            available: false,
            priceKobo: null,
          },
        ],
      };
    },
  );
  app.post(
    "/api/services/checkout",
    {
      preHandler: authenticate,
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    },
    async (req) => {
      allow(req, ["consumer", "retailer"]);
      requireValue(
        config.PAYMENT_PROVIDER === "paystack",
        "Subscription checkout requires Paystack configuration.",
        503,
      );
      const input = z
        .object({ idempotencyKey: z.string().min(8).max(120) })
        .parse(req.body);
      const user = await db.user.findUniqueOrThrow({
        where: { id: req.actor.id },
      });
      const order = await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id=${user.id} FOR UPDATE`;
        return tx.serviceOrder.upsert({
          where: {
            userId_idempotencyKey: {
              userId: user.id,
              idempotencyKey: input.idempotencyKey,
            },
          },
          create: {
            id: `VS-SUB-${randomUUID()}`,
            userId: user.id,
            amountKobo: config.CUSTOMER_SUBSCRIPTION_PRICE_KOBO,
            idempotencyKey: input.idempotencyKey,
          },
          update: {},
        });
      });
      if (order.status === "settled")
        return { id: order.id, status: order.status };
      if (order.checkoutUrl)
        return { id: order.id, checkoutUrl: order.checkoutUrl };
      return db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM "ServiceOrder" WHERE id = ${order.id} FOR UPDATE`;
          const current = await tx.serviceOrder.findUniqueOrThrow({
            where: { id: order.id },
          });
          if (current.status === "settled")
            return { id: current.id, status: current.status };
          if (current.checkoutUrl)
            return { id: current.id, checkoutUrl: current.checkoutUrl };
          const result = await initializePaystack({
            id: current.id,
            email: user.email,
            amountKobo: current.amountKobo,
            callbackUrl: `${config.PUBLIC_API_URL}/api/services/callback`,
          });
          await tx.serviceOrder.update({
            where: { id: current.id },
            data: { checkoutUrl: result.checkoutUrl },
          });
          return { id: current.id, checkoutUrl: result.checkoutUrl };
        },
        { timeout: 20000 },
      );
    },
  );
  app.post(
    "/api/services/orders/:id/verify",
    {
      preHandler: authenticate,
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
    },
    async (req) => {
      allow(req, ["consumer", "retailer"]);
      const { id } = z
        .object({ id: z.string().regex(/^VS-SUB-[a-f0-9-]{36}$/) })
        .parse(req.params);
      return checkOrder(id, req.actor.id);
    },
  );
  app.get("/api/services/callback", async (req, reply) => {
    const { reference } = z
      .object({ reference: z.string().regex(/^VS-SUB-[a-f0-9-]{36}$/) })
      .parse(req.query);
    const result = await checkOrder(reference);
    return reply
      .header("Cache-Control", "no-store")
      .type("text/html")
      .send(
        `<!doctype html><html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Verysure Plus</title><body style="background:#faf7f0;font-family:Arial;padding:32px"><h1>${result.status === "settled" ? "Subscription activated" : "Payment pending"}</h1><p>Return to the scanned product in Verysure. Your saved allergies will be checked automatically. Your access updates automatically after payment is confirmed.</p></body></html>`,
      );
  });
  app.post("/api/services/check", { preHandler: authenticate }, async (req) => {
    allow(req, ["consumer", "retailer"]);
    const input = z
      .object({
        code: qrValue,
        concerns: z
          .array(z.string().trim().min(1).max(80))
          .min(1)
          .max(30)
          .optional(),
        useSavedAllergies: z.boolean().optional(),
        verificationId: z.string().uuid().optional(),
        idempotencyKey: key.optional(),
      })
      .parse(req.body);
    requireValue(
      input.useSavedAllergies
        ? !!input.verificationId && !input.concerns
        : !!input.concerns,
      "Use a scanned product and saved allergies, or provide concerns for a manual check.",
    );
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${req.actor.id} FOR UPDATE`;
      const account = await tx.user.findUniqueOrThrow({
        where: { id: req.actor.id },
        select: { serviceTrialUsed: true, allergies: true },
      });
      const concerns = input.useSavedAllergies
        ? account.allergies
        : input.concerns!;
      requireValue(
        concerns.length,
        "Save your allergies before checking a product.",
        400,
      );
      if (input.useSavedAllergies) {
        const scan = await tx.verification.findFirst({
          where: {
            id: input.verificationId,
            userId: req.actor.id,
            code: input.code,
          },
        });
        requireValue(
          scan?.verdict === "GENUINE",
          "Use your own confirmed product scan for an automatic allergy check.",
          404,
        );
      }
      const canonical = await canonicalCodeValue(tx, input.code);
      const code = await tx.productCode.findUnique({
        where: { value: canonical || input.code },
        include: {
          batch: {
            include: {
              product: {
                include: { manufacturer: { include: { user: true } } },
              },
            },
          },
        },
      });
      const requestHash = createHash("sha256")
        .update(
          JSON.stringify({
            code: input.code,
            concerns,
            ...(input.useSavedAllergies
              ? {
                  declaration: code
                    ? [
                        code.batch.product.ingredients,
                        code.batch.product.allergens,
                        code.batch.product.specialChemicals,
                      ]
                    : null,
                }
              : {}),
          }),
        )
        .digest("hex");
      // Opening a scan again, retrying, or remounting a screen must not spend another check.
      const requestKey = input.useSavedAllergies
        ? `saved:${input.verificationId}:${requestHash.slice(0, 32)}`
        : input.idempotencyKey || randomUUID();

      const membership = await tx.serviceMembership.findUnique({
        where: { userId: req.actor.id },
      });
      const active = !!membership && membership.expiresAt > new Date();
      const access = {
        trial: trialStatus(account.serviceTrialUsed),
        membership: { active, expiresAt: membership?.expiresAt.toISOString() },
      };
      const cached = await tx.serviceCheck.findUnique({
        where: {
          userId_idempotencyKey: {
            userId: req.actor.id,
            idempotencyKey: requestKey,
          },
        },
      });
      if (cached && !input.useSavedAllergies) {
        requireValue(
          cached.requestHash === requestHash,
          "This check request was already used for different details.",
          409,
        );
        return { ...(cached.result as Record<string, unknown>), ...access };
      }
      if (!cached && !active && account.serviceTrialUsed >= FREE_CHECK_LIMIT)
        throw new ApiError(
          403,
          "A subscription is required to continue these checks.",
          "SUBSCRIPTION_REQUIRED",
        );
      requireValue(
        code &&
          !code.blocked &&
          code.batch.status === "active" &&
          code.batch.approvalStatus === "approved" &&
          code.batch.paidAt &&
          code.batch.product.manufacturer.status === "approved" &&
          code.batch.product.manufacturer.user.status === "active" &&
          code.batch.manufactured <= new Date() &&
          code.batch.expires >=
            new Date(new Date().toISOString().slice(0, 10)) &&
          code.batch.product.registrationStatus === "approved",
        "This code has no approved, active manufacturer record.",
        404,
      );
      const body = await tx.certifyingBody.findUnique({
        where: { code: code.batch.agency },
      });
      requireValue(
        body?.active,
        "This product's certifying body is currently inactive.",
        409,
      );
      if (cached)
        return { ...(cached.result as Record<string, unknown>), ...access };
      const p = code.batch.product;
      const ingredients = Array.isArray(p.ingredients) ? p.ingredients : [];
      requireValue(
        ingredients.length || p.allergens.trim() || p.specialChemicals.trim(),
        "The manufacturer has not supplied ingredient or allergen details for this product.",
        409,
      );
      const { matches, ingredientMatches } = matchAllergens(
        ingredients,
        p.allergens,
        p.specialChemicals,
        concerns,
      );
      const result = {
        checkedAt: new Date().toISOString(),
        product: p.name,
        ingredients,
        allergens: p.allergens,
        specialChemicals: p.specialChemicals,
        matches,
        ingredientMatches,
        concerns,
        notice:
          "Matches use manufacturer declarations, not laboratory testing. No match does not establish safety or rule out cross-contact. Read the physical label and seek professional advice for an allergy.",
      };
      if (!active)
        await tx.user.update({
          where: { id: req.actor.id },
          data: { serviceTrialUsed: { increment: 1 } },
        });
      await tx.serviceCheck.create({
        data: {
          userId: req.actor.id,
          idempotencyKey: requestKey,
          requestHash,
          result: result as Prisma.InputJsonValue,
        },
      });
      return {
        ...result,
        trial: trialStatus(account.serviceTrialUsed + (active ? 0 : 1)),
        membership: access.membership,
      };
    });
  });
}
