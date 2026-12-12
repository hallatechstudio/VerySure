import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticate, allow } from "./auth.js";
import { config } from "./config.js";
import { db } from "./db.js";
import { requireValue } from "./security.js";
import {
  initializePaystack,
  verifyPaystack,
  type PaystackTransaction,
} from "./paystack.js";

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
  app.get(
    "/api/services/catalog",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["consumer", "retailer"]);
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
      const order = await db.serviceOrder.upsert({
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
        `<!doctype html><html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Verysure Plus</title><body style="background:#faf7f0;font-family:Arial;padding:32px"><h1>${result.status === "settled" ? "Subscription activated" : "Payment pending"}</h1><p>Return to Verysure → More → Optional paid services and tap Check payment.</p></body></html>`,
      );
  });
  app.post("/api/services/check", { preHandler: authenticate }, async (req) => {
    allow(req, ["consumer", "retailer"]);
    const membership = await db.serviceMembership.findUnique({
      where: { userId: req.actor.id },
    });
    requireValue(
      membership && membership.expiresAt > new Date(),
      "An active Verysure Plus subscription is required.",
      403,
    );
    const input = z
      .object({
          code: z.string().trim().min(1).max(2048),
        concerns: z.array(z.string().trim().min(1).max(80)).min(1).max(30),
      })
      .parse(req.body);
    const code = await db.productCode.findUnique({
      where: { value: input.code },
      include: {
        batch: { include: { product: { include: { manufacturer: true } } } },
      },
    });
    requireValue(
      code &&
        !code.blocked &&
        code.batch.status === "active" &&
        code.batch.approvalStatus === "approved" &&
        code.batch.paidAt &&
        code.batch.product.manufacturer.status === "approved",
      "This code has no approved, active manufacturer record.",
      404,
    );
    const body = await db.certifyingBody.findUnique({
      where: { code: code.batch.agency },
    });
    requireValue(
      body?.active,
      "This product's certifying body is currently inactive.",
      409,
    );
    const p = code.batch.product;
    const ingredients = Array.isArray(p.ingredients) ? p.ingredients : [];
    const declaration =
      `${JSON.stringify(ingredients)} ${p.allergens} ${p.specialChemicals}`.toLowerCase();
    const aliases: Record<string, string[]> = {
      milk: ["milk", "whey", "casein", "lactose"],
      dairy: ["milk", "whey", "casein", "lactose"],
      gluten: ["gluten", "wheat", "barley", "rye"],
      soy: ["soy", "soya"],
      peanut: ["peanut", "groundnut"],
      peanuts: ["peanut", "groundnut"],
    };
    const matches = input.concerns.filter((c) =>
      (aliases[c.toLowerCase()] || [c.toLowerCase()]).some((term) =>
        declaration.includes(term),
      ),
    );
    return {
      product: p.name,
      ingredients,
      allergens: p.allergens,
      specialChemicals: p.specialChemicals,
      matches,
      notice:
        "Matches use manufacturer declarations, not laboratory testing. No match does not establish safety or rule out cross-contact. Read the physical label and seek professional advice for an allergy.",
    };
  });
}
