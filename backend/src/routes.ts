import { randomBytes, randomUUID, createHmac, randomInt } from "node:crypto";
import sharp from "sharp";
import jsQrModule from "jsqr";
import type { QRCode, Options as QrOptions } from "jsqr";
import { z } from "zod";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { db } from "./db.js";
import { authenticate, allow } from "./auth.js";
import { config } from "./config.js";
import {
  ApiError,
  hashPassword,
  requireValue,
  safeEqual,
  signPhoto,
} from "./security.js";
import {
  amount,
  date,
  id,
  key,
  location,
  publicId,
  qrValue,
  text,
} from "./validation.js";
import { credit, lockWallets, settlePayment, verifyProduct } from "./wallet.js";
import { initiateCheckout } from "./providers.js";
import { verificationDto, publicUserSelect, photoUrl } from "./state.js";
import { issueNumber } from "./identifiers.js";
import { ownPhotos, productInput, productDto } from "./workspace.js";
import { commandId } from "./commands.js";
import { payAndSubmitBatch } from "./batch-submissions.js";
import { saveUpload, readUpload } from "./file-storage.js";
import {
  registeredCode,
  codeFormat,
  validateSymbol,
  canonicalCodeValue,
  retailEquivalent,
} from "./product-codes.js";
import { activeAgency, agencyCode } from "./certifying-bodies.js";
const decodeQr = jsQrModule as unknown as (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options?: QrOptions,
) => QRCode | null;
const params = (req: FastifyRequest) => z.object({ id }).parse(req.params);
async function updateReportStatus(req: FastifyRequest) {
  allow(req, ["admin"]);
  const input = z
    .object({
      status: z.enum(["open", "investigating", "resolved"]),
      expectedStatus: z.enum(["open", "investigating", "resolved"]).optional(),
      note: z.string().trim().max(3000).optional(),
      assignedToId: z
        .string()
        .regex(/^\d{6}$/)
        .nullable()
        .optional(),
    })
    .strict()
    .parse(req.body);
  const reportId = params(req).id;
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Report" WHERE id=${reportId} FOR UPDATE`;
    const report = await tx.report.findUnique({ where: { id: reportId } });
    requireValue(report, "Report not found.", 404);
    requireValue(
      req.actor.role === "admin" || report.agency === req.actor.organization,
      "Report not found.",
      404,
    );
    requireValue(
      !input.expectedStatus || report.status === input.expectedStatus,
      "This report was updated by another reviewer. Refresh before saving.",
      409,
    );
    if (input.assignedToId)
      requireValue(
        await tx.user.findFirst({
          where: {
            id: input.assignedToId,
            status: "active",
            OR: [
              { role: "admin" },
              { role: "monitor", organization: report.agency },
            ],
          },
        }),
        "Assign an active officer from this report's certifying body or an administrator.",
      );
    if (
      report.status === input.status &&
      !input.note &&
      (input.assignedToId === undefined ||
        input.assignedToId === report.assignedToId)
    )
      return { ok: true };
    await tx.report.update({
      where: { id: reportId },
      data: {
        status: input.status,
        ...(input.assignedToId !== undefined
          ? { assignedToId: input.assignedToId }
          : {}),
      },
    });
    await tx.reportUpdate.create({
      data: {
        reportId,
        actorId: req.actor.id,
        status: input.status,
        note: input.note || "",
        assignedToId:
          input.assignedToId === undefined
            ? report.assignedToId
            : input.assignedToId,
      },
    });
    if (input.assignedToId && input.assignedToId !== report.assignedToId)
      await tx.notification.create({
        data: {
          userId: input.assignedToId,
          title: "Product report assigned",
          body: `${report.product} · Reference ${reportId.slice(0, 8)}`,
        },
      });
    if (report.status !== input.status)
      await tx.notification.create({
        data: {
          userId: report.userId,
          title: "Report status updated",
          body: `${report.product}: ${input.status}`,
        },
      });
    await tx.auditLog.create({
      data: {
        actorId: req.actor.id,
        action: "report.status",
        targetId: reportId,
        details: input,
      },
    });
    return { ok: true };
  });
}
async function approved(req: FastifyRequest) {
  allow(req, ["manufacturer"]);
  const m = await db.manufacturer.findUnique({ where: { id: req.actor.id } });
  requireValue(
    m?.status === "approved" && (await activeAgency(m.agency)),
    "Admin must approve your company before you can submit products or batches.",
    403,
  );
  return m;
}
export async function routes(app: FastifyInstance) {
  app.patch("/api/profile", { preHandler: authenticate }, async (req) => {
    const input = z
      .object({
        name: text(),
        phone: z
          .string()
          .regex(/^\+?[\d\s-]{10,15}$/)
          .transform((s) => s.replace(/[\s-]/g, "")),
        address: text(500),
        company: text().optional(),
        locationEnabled: z.boolean().optional(),
      })
      .strict()
      .parse(req.body);
    if (req.actor.role === "manufacturer" && input.company) {
      const company = await db.manufacturer.findUniqueOrThrow({
        where: { id: req.actor.id },
      });
      requireValue(
        company.name === input.company,
        "Use the company application to change company information for certifying-body review.",
        409,
      );
    }
    await db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: req.actor.id }, data: input });
      await tx.auditLog.create({
        data: {
          actorId: req.actor.id,
          action: "profile.update",
          targetId: req.actor.id,
          details: { fields: Object.keys(input) },
        },
      });
    });
    return { ok: true };
  });
  app.post("/api/verify", { preHandler: authenticate }, async (req) => {
    const input = z
      .object({
        code: qrValue,
        idempotencyKey: key,
        location,
      })
      .strict()
      .parse(req.body);
    const result = await verifyProduct(
      req.actor.id,
      input.code,
      input.idempotencyKey,
      req.actor.locationEnabled ? input.location : undefined,
    );
    const record = await db.verification.findUniqueOrThrow({
      where: { id: result.id },
      include: { product: { include: { manufacturer: true } }, batch: true },
    });
    const { product, batch, ...verification } = record;
    return {
      ...verificationDto(verification),
      details:
        product && batch
          ? {
              product: productDto(product),
              batch: {
                ...batch,
                cartonCount: undefined,
                unitsPerCarton: undefined,
                unitCount: undefined,
                activationFeeKobo: undefined,
                paidAt: undefined,
                manufactured: batch.manufactured.toISOString().slice(0, 10),
                expires: batch.expires.toISOString().slice(0, 10),
              },
              manufacturer: {
                id: product.manufacturer.id,
                name: product.manufacturer.name,
                category: product.manufacturer.category,
                rc: product.manufacturer.rc,
                status: product.manufacturer.status,
                approval: product.manufacturer.approval,
              },
            }
          : undefined,
    };
  });
  for (const [method, url] of [
    ["GET", "/api/wallet/recipient/:id"],
    ["POST", "/api/wallet/transfer"],
  ] as const) {
    app.route({
      method,
      url,
      preHandler: authenticate,
      handler: async () => {
        throw new ApiError(410, "Wallet transfers are no longer available.");
      },
    });
  }
  app.post("/api/payments", { preHandler: authenticate }, async (req) => {
    allow(req, ["manufacturer"]);
    const input = z
      .object({
        amountKobo: amount.min(10000),
        method: z.enum([
          "Moniepoint transfer",
          "International card",
          "Paystack checkout",
        ]),
        idempotencyKey: key,
      })
      .strict()
      .parse(req.body);
    let payment = await db.payment.findUnique({
      where: {
        userId_idempotencyKey: {
          userId: req.actor.id,
          idempotencyKey: input.idempotencyKey,
        },
      },
    });
    if (!payment) {
      try {
        payment = await db.payment.create({
          data: {
            id: `VS-PAY-${randomUUID()}`,
            userId: req.actor.id,
            ...input,
            provider: config.PAYMENT_PROVIDER,
          },
        });
      } catch (error) {
        if ((error as { code?: string }).code !== "P2002") throw error;
        // A concurrent retry may have created the same request in the meantime.
        payment = await db.payment.findUnique({
          where: {
            userId_idempotencyKey: {
              userId: req.actor.id,
              idempotencyKey: input.idempotencyKey,
            },
          },
        });
        if (!payment) throw error;
      }
    }
    requireValue(
      payment.amountKobo === input.amountKobo &&
        payment.method === input.method,
      "This request key was already used for another payment.",
      409,
    );
    if (
      payment.provider !== "demo" &&
      !payment.checkoutUrl &&
      payment.status === "pending"
    ) {
      requireValue(
        payment.provider === config.PAYMENT_PROVIDER,
        "This payment uses a previous provider. Create a new payment.",
        409,
      );
      payment = await db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM "Payment" WHERE id=${payment!.id} FOR UPDATE`;
          const current = await tx.payment.findUniqueOrThrow({
            where: { id: payment!.id },
          });
          if (current.checkoutUrl || current.status !== "pending")
            return current;
          const checkout = await initiateCheckout({
            ...current,
            email: req.actor.email,
          });
          return tx.payment.update({
            where: { id: current.id },
            data: checkout,
          });
        },
        { timeout: 25000 },
      );
    }
    return payment;
  });
  app.post(
    "/api/payments/:id/confirm-demo",
    { preHandler: authenticate },
    async (req) => {
      requireValue(
        config.NODE_ENV !== "production" &&
          config.PAYMENT_PROVIDER === "demo" &&
          config.ALLOW_DEMO_PAYMENTS,
        "Demo settlement is disabled.",
        403,
      );
      const payment = await db.payment.findFirst({
        where: { id: params(req).id, userId: req.actor.id, provider: "demo" },
      });
      requireValue(payment, "Payment not found.", 404);
      return settlePayment(payment.id);
    },
  );
  app.post(
    "/api/payments/:id/cancel",
    { preHandler: authenticate },
    async (req) => {
      const result = await db.payment.updateMany({
        where: {
          id: params(req).id,
          userId: req.actor.id,
          status: "pending",
          provider: { not: "paystack" },
        },
        data: { status: "cancelled" },
      });
      requireValue(
        result.count === 1,
        "Only your pending payments can be cancelled.",
        409,
      );
      return { ok: true };
    },
  );
  app.post(
    "/api/payments/webhook",
    {
      config: {
        rawBody: true,
        rateLimit: { max: 120, timeWindow: "1 minute" },
      },
    },
    async (req) => {
      requireValue(
        config.PAYMENT_WEBHOOK_SECRET,
        "Payment webhook is not configured.",
        503,
      );
      const raw = req.rawBody;
      requireValue(typeof raw === "string", "Missing raw payment payload.");
      const signature = req.headers["x-verysure-signature"];
      requireValue(
        typeof signature === "string" && /^[a-f0-9]{128}$/i.test(signature),
        "Missing or invalid payment signature.",
        401,
      );
      const expected = createHmac("sha512", config.PAYMENT_WEBHOOK_SECRET)
        .update(raw)
        .digest("hex");
      requireValue(
        safeEqual(expected, signature.toLowerCase()),
        "Invalid payment signature.",
        401,
      );
      const input = z
        .object({
          reference: text(150),
          amountKobo: amount.min(10000),
          currency: z.literal("NGN"),
          status: z.literal("success"),
          externalRef: text(200),
        })
        .strict()
        .parse(req.body);
      const payment = await db.payment.findUnique({
        where: { id: input.reference },
      });
      requireValue(payment?.provider === "gateway", "Payment not found.", 404);
      return settlePayment(input.reference, input);
    },
  );
  app.post(
    "/api/photos",
    {
      preHandler: authenticate,
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    },
    async (req) => {
      const file = await req.file({
        limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 },
      });
      requireValue(file, "Attach one image.");
      requireValue(
        ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype),
        "Use a JPEG, PNG or WebP image.",
      );
      const bytes = await file.toBuffer();
      const isPng = bytes
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      const isJpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
      const isWebp =
        bytes.toString("ascii", 0, 4) === "RIFF" &&
        bytes.toString("ascii", 8, 12) === "WEBP";
      requireValue(
        isPng || isJpeg || isWebp,
        "The uploaded bytes must be a JPEG, PNG or WebP image.",
      );
      let buffer: Buffer;
      try {
        buffer = await sharp(bytes, { limitInputPixels: 20_000_000 })
          .rotate()
          .resize({
            width: 1600,
            height: 1600,
            fit: "inside",
            withoutEnlargement: true,
          })
          .jpeg({ quality: 80 })
          .toBuffer();
      } catch {
        throw new ApiError(400, "The image cannot be processed.");
      }
      const photo = await saveUpload(req.actor.id, buffer);
      return { photoId: photo.id, url: photoUrl(photo.id) };
    },
  );
  app.get("/api/photos/:id", async (req, reply) => {
    const { id: photoId } = params(req);
    const input = z
      .object({
        expires: z.coerce.number().int(),
        signature: z.string().regex(/^[a-f0-9]{64}$/),
      })
      .parse(req.query);
    const now = Math.floor(Date.now() / 1000);
    requireValue(
      input.expires >= now &&
        input.expires <= now + 601 &&
        safeEqual(signPhoto(photoId, input.expires), input.signature),
      "Photo link has expired or is invalid.",
      403,
    );
    const photo = await db.photo.findUnique({ where: { id: photoId } });
    requireValue(photo, "Photo not found.", 404);
    reply
      .header("Cache-Control", "private, no-store")
      .header("X-Content-Type-Options", "nosniff")
      .type(photo.mimeType);
    if (photo.kind === "document")
      reply.header(
        "Content-Disposition",
        `inline; filename*=UTF-8''${encodeURIComponent(photo.filename || "document")}`,
      );
    return readUpload(photo);
  });
  app.post("/api/reports", { preHandler: authenticate }, async (req) => {
    const input = z
      .object({
        product: text(),
        code: z.string().max(2048).default(""),
        description: text(5000).min(10),
        photoId: z.uuid().optional(),
        location,
        idempotencyKey: key.optional(),
      })
      .strict()
      .parse(req.body);
    if (input.photoId)
      requireValue(
        await db.photo.findFirst({
          where: { id: input.photoId, userId: req.actor.id, kind: "image" },
        }),
        "Attach a photo from your account.",
        403,
      );
    return db.$transaction(async (tx) => {
      const reportId = input.idempotencyKey
        ? commandId(req.actor.id, "report", input.idempotencyKey)
        : undefined;
      if (reportId) {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id=${req.actor.id} FOR UPDATE`;
        const existing = await tx.report.findUnique({
          where: { id: reportId },
        });
        if (existing) {
          requireValue(
            existing.userId === req.actor.id &&
              existing.product === input.product &&
              existing.code === input.code &&
              existing.description === input.description &&
              existing.photoId === (input.photoId ?? null),
            "This report request was already used with different details.",
            409,
          );
          return { ...existing, assignedToId: undefined };
        }
      }
      const canonical = await canonicalCodeValue(tx, input.code);
      const knownCode = canonical
        ? await tx.productCode.findUnique({
            where: { value: canonical },
            select: { batch: { select: { agency: true } } },
          })
        : null;
      const report = await tx.report.create({
        data: {
          ...(reportId ? { id: reportId } : {}),
          userId: req.actor.id,
          product: input.product,
          code: input.code,
          agency: knownCode?.batch.agency ?? "NAFDAC",
          description: input.description,
          photoId: input.photoId,
          latitude: req.actor.locationEnabled
            ? input.location?.latitude
            : undefined,
          longitude: req.actor.locationEnabled
            ? input.location?.longitude
            : undefined,
        },
      });
      const reviewers = await tx.user.findMany({
        where: {
          OR: [
            { role: "admin" },
            { role: "monitor", organization: report.agency },
          ],
          status: "active",
          id: { not: req.actor.id },
        },
        select: { id: true },
      });
      await tx.notification.createMany({
        data: [
          {
            userId: req.actor.id,
            title: "Report received",
            body: `${input.product}: submitted for regulator review.`,
          },
          ...reviewers.map((reviewer) => ({
            userId: reviewer.id,
            title: "New product report",
            body: `${input.product}: report ${report.id.slice(0, 8)} awaits review in your Reports workspace.`,
          })),
        ],
      });
      return { ...report, assignedToId: undefined };
    });
  });
  app.post("/api/messages", { preHandler: authenticate }, async (req) => {
    allow(req, ["consumer", "retailer", "wholesaler"]);
    const input = z
      .object({
        manufacturerId: publicId,
        subject: text(200),
        body: text(5000),
        idempotencyKey: key.optional(),
      })
      .strict()
      .parse(req.body);
    requireValue(
      await db.manufacturer.findFirst({
        where: {
          id: input.manufacturerId,
          status: "approved",
          user: { status: "active" },
        },
      }),
      "Choose an approved manufacturer.",
    );
    const { idempotencyKey, ...data } = input;
    return db.$transaction(async (tx) => {
      const messageId = idempotencyKey
        ? commandId(req.actor.id, "message", idempotencyKey)
        : undefined;
      if (messageId) {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id=${req.actor.id} FOR UPDATE`;
        const existing = await tx.message.findUnique({
          where: { id: messageId },
        });
        if (existing) {
          requireValue(
            existing.userId === req.actor.id &&
              existing.manufacturerId === data.manufacturerId &&
              existing.subject === data.subject &&
              existing.body === data.body,
            "This message request was already used with different details.",
            409,
          );
          return existing;
        }
      }
      const message = await tx.message.create({
        data: {
          ...(messageId ? { id: messageId } : {}),
          userId: req.actor.id,
          ...data,
        },
      });
      await tx.notification.create({
        data: {
          userId: data.manufacturerId,
          title: "New customer enquiry",
          body: data.subject,
        },
      });
      return message;
    });
  });
  app.post(
    "/api/messages/:id/reply",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["manufacturer"]);
      const input = z
        .object({ reply: text(5000) })
        .strict()
        .parse(req.body);
      return db.$transaction(async (tx) => {
        const message = await tx.message.findFirst({
          where: { id: params(req).id, manufacturerId: req.actor.id },
        });
        requireValue(message, "Message not found.", 404);
        await tx.message.update({ where: { id: message.id }, data: input });
        await tx.notification.create({
          data: {
            userId: message.userId,
            title: "A manufacturer replied",
            body: message.subject,
          },
        });
        return { ok: true };
      });
    },
  );
  app.post(
    "/api/notifications/read",
    { preHandler: authenticate },
    async (req) => {
      const input = z
        .object({ id: id.optional(), all: z.boolean().optional() })
        .strict()
        .parse(req.body);
      requireValue(input.id || input.all, "Choose a notification.");
      await db.notification.updateMany({
        where: { userId: req.actor.id, ...(input.all ? {} : { id: input.id }) },
        data: { read: true },
      });
      return { ok: true };
    },
  );
  app.post("/api/products", { preHandler: authenticate }, async (req) => {
    await approved(req);
    const input = productInput.parse(req.body);
    return db.$transaction(async (tx) => {
      await ownPhotos(tx, req.actor.id, input.referencePhotoIds);
      const product = await tx.product.create({
        data: { manufacturerId: req.actor.id, ...input },
      });
      await tx.auditLog.create({
        data: {
          actorId: req.actor.id,
          action: "product.create",
          targetId: product.id,
        },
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
            title: "Product registration awaiting verification",
            body: `${product.name}: ${product.regulatory}`,
          })),
        });
      return productDto(product);
    });
  });
  app.get(
    "/api/manufacturer/codes",
    { preHandler: authenticate },
    async (req) => {
      await approved(req);
      const query = z
        .object({
          cursor: z.string().max(2048).optional(),
          batchId: id.optional(),
        })
        .strict()
        .parse(req.query);
      const rows = await db.productCode.findMany({
        where: {
          batch: { product: { manufacturerId: req.actor.id } },
          ...(query.batchId ? { batchId: query.batchId } : {}),
        },
        orderBy: { value: "asc" },
        take: 101,
        ...(query.cursor ? { cursor: { value: query.cursor }, skip: 1 } : {}),
      });
      return {
        items: rows.slice(0, 100).map((code) => ({
          ...code,
          photo: code.photoId ? photoUrl(code.photoId) : undefined,
        })),
        nextCursor: rows.length > 100 ? rows[99].value : null,
      };
    },
  );
  app.post(
    "/api/manufacturer/qr-images",
    {
      preHandler: authenticate,
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
    },
    async (req) => {
      await approved(req);
      const file = await req.file();
      requireValue(file, "Choose a QR image to upload.");
      requireValue(
        ["image/png", "image/jpeg", "image/webp"].includes(file.mimetype),
        "Use a PNG, JPEG or WebP QR image.",
      );
      const bytes = await file.toBuffer();
      const validBytes =
        bytes
          .subarray(0, 8)
          .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
        (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) ||
        (bytes.toString("ascii", 0, 4) === "RIFF" &&
          bytes.toString("ascii", 8, 12) === "WEBP");
      requireValue(
        validBytes,
        "The uploaded QR file must contain a PNG, JPEG or WebP image.",
      );
      let pixels: { data: Buffer; info: { width: number; height: number } };
      let stored: Buffer;
      try {
        const image = sharp(bytes, { limitInputPixels: 16_000_000 })
          .rotate()
          .resize({
            width: 2000,
            height: 2000,
            fit: "inside",
            withoutEnlargement: true,
          })
          .flatten({ background: "white" });
        pixels = await image
          .clone()
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        stored = await image.jpeg({ quality: 95 }).toBuffer();
      } catch {
        throw new ApiError(
          400,
          "This QR image is invalid or too large to process.",
        );
      }
      const decoded = decodeQr(
        new Uint8ClampedArray(pixels.data),
        pixels.info.width,
        pixels.info.height,
        { inversionAttempts: "attemptBoth" },
      );
      requireValue(
        decoded?.data,
        "No readable QR code found. Upload one clear QR code per image.",
      );
      const value = qrValue.parse(decoded.data);
      const photo = await db.photo.create({
        data: {
          userId: req.actor.id,
          storageKey: `qr-${randomUUID()}.jpg`,
          data: new Uint8Array(stored),
          qrValue: value,
        },
      });
      return { photoId: photo.id, value };
    },
  );
  app.post(
    "/api/batches",
    { preHandler: authenticate, bodyLimit: 12 * 1024 * 1024 },
    async (req) => {
      const manufacturer = await approved(req);
      const input = z
        .object({
          draftId: z.uuid().optional(),
          productId: id,
          number: text(),
          quantity: z.number().int().min(1).max(100000),
          codeLevel: z.enum(["batch", "carton", "unit"]).optional(),
          cartonCount: z.number().int().min(0).max(2000000000).default(0),
          unitsPerCarton: z.number().int().min(0).max(2000000000).default(0),
          codes: z.array(registeredCode).min(1).max(100000).optional(),
          format: codeFormat.optional(),
          manufactured: date,
          expires: date,
          type: z.enum(["qr", "barcode"]).default("qr"),
          qrImageIds: z.array(z.uuid()).min(1).max(100000).optional(),
          existingCodes: z.array(qrValue).min(1).max(100000).optional(),
        })
        .strict()
        .refine(
          (value) =>
            [value.qrImageIds, value.existingCodes, value.codes].filter(Boolean)
              .length <= 1,
          "Choose either uploaded QR images or existing QR values, not both.",
        )
        .parse(req.body);
      requireValue(
        input.expires > input.manufactured,
        "Expiry must be after manufacture.",
      );
      requireValue(
        await db.product.findFirst({
          where: { id: input.productId, manufacturerId: req.actor.id },
        }),
        "Product not found.",
        404,
      );
      const assigned = await db.issuedBatch.findUnique({
        where: { number: input.number },
      });
      requireValue(
        !assigned || assigned.manufacturerId === req.actor.id,
        "That official batch number belongs to another manufacturer.",
        403,
      );
      if (/^(NAFDAC|SON)-/.test(input.number))
        requireValue(
          assigned?.manufacturerId === req.actor.id,
          "Use an official batch number issued to your company.",
        );
      const level = input.codeLevel || "unit"; // Older clients retain their per-unit interpretation.
      const physicalUnits = input.cartonCount * input.unitsPerCarton;
      requireValue(
        Number.isSafeInteger(physicalUnits) && physicalUnits <= 2000000000,
        "The total physical-unit count is too large.",
      );
      requireValue(
        level !== "carton" || input.cartonCount > 0,
        "Enter the carton count for carton-level codes.",
      );
      const format =
        input.format || (input.type === "barcode" ? "code128" : "qrcode");
      requireValue(
        !(
          input.type === "barcode" &&
          !input.codes &&
          !input.existingCodes &&
          !input.qrImageIds
        ) || format === "code128",
        "Generated barcodes use Code 128; import officially assigned retail barcode values.",
      );
      const generatedCount =
        level === "batch"
          ? 1
          : level === "carton"
            ? input.cartonCount
            : input.quantity;
      requireValue(
        input.codes ||
          input.existingCodes ||
          input.qrImageIds ||
          generatedCount <= 100000,
        "Generate at most 100,000 distinct symbols in one request; carton and unit tracking counts can be larger for a shared batch code.",
      );
      const descriptorByValue = new Map(
        input.codes?.map((code) => [code.value, code]),
      );
      const generatedPrefix = randomBytes(5).toString("hex").toUpperCase();
      const images: Awaited<ReturnType<typeof db.photo.findMany>> = [];
      if (input.qrImageIds)
        for (let start = 0; start < input.qrImageIds.length; start += 1000)
          images.push(
            ...(await db.photo.findMany({
              where: {
                id: { in: input.qrImageIds.slice(start, start + 1000) },
                userId: req.actor.id,
                qrValue: { not: null },
              },
            })),
          );
      const imageById = new Map(images.map((image) => [image.id, image]));
      const imageByValue = new Map(
        images.map((image) => [image.qrValue, image]),
      );
      if (input.qrImageIds)
        requireValue(
          images.length === input.qrImageIds.length,
          "Choose QR images uploaded by your account.",
        );
      const values =
        input.codes?.map((code) => code.value) ??
        input.existingCodes ??
        (input.qrImageIds
          ? input.qrImageIds.map((imageId) => imageById.get(imageId)!.qrValue!)
          : undefined) ??
        Array.from(
          {
            length:
              level === "batch"
                ? 1
                : level === "carton"
                  ? input.cartonCount
                  : input.quantity,
          },
          (_, i) => `VS-${generatedPrefix}-${String(i + 1).padStart(4, "0")}`,
        );
      requireValue(
        new Set(values).size === values.length &&
          (level !== "unit" || values.length === input.quantity) &&
          (level !== "carton" || values.length === input.cartonCount),
        "Use distinct registered values. Carton-level coding needs one value per carton; a batch-level value can be shared across its cartons and units.",
      );
      for (const value of values) {
        const descriptor = descriptorByValue.get(value);
        validateSymbol(
          value,
          descriptor?.type || input.type,
          descriptor?.format || format,
        );
      }
      return db.$transaction(
        async (tx) => {
          if (input.draftId) {
            await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${input.draftId}, 0))::text AS locked`;
            const saved = await tx.batchDraft.findFirst({
              where: {
                id: input.draftId,
                userId: req.actor.id,
                deletedAt: null,
              },
            });
            requireValue(saved, "Save this draft before continuing.", 404);
            if (saved.batchId) {
              const existing = await tx.batch.findFirst({
                where: {
                  id: saved.batchId,
                  product: { manufacturerId: req.actor.id },
                },
              });
              requireValue(
                existing,
                "This batch was deleted. Create a new draft.",
                409,
              );
              return existing;
            }
          }
          await tx.$queryRaw`SELECT id FROM "Product" WHERE id=${input.productId} FOR UPDATE`;
          const product = await tx.product.findFirst({
            where: { id: input.productId, manufacturerId: req.actor.id },
          });
          requireValue(product, "Product not found.", 404);
          requireValue(
            product.registrationStatus === "approved" &&
              product.regulatory.trim(),
            "Verify this product registration once before creating batches. Open Products for its status.",
            409,
          );
          await tx.$queryRaw`SELECT id FROM "Manufacturer" WHERE id=${req.actor.id} FOR SHARE`;
          await tx.$queryRaw`SELECT id FROM "User" WHERE id=${req.actor.id} FOR SHARE`;
          const profile = await tx.manufacturer.findUniqueOrThrow({
            where: { id: req.actor.id },
          });
          requireValue(
            profile.status === "approved",
            "Manufacturer approval is required.",
            403,
          );
          for (let start = 0; start < values.length; start += 1000) {
            const part = values.slice(start, start + 1000);
            const candidates = part.flatMap((value) => {
              const alias = retailEquivalent(value);
              return alias ? [value, alias] : [value];
            });
            const existing = await tx.productCode.findMany({
              where: { value: { in: candidates } },
              select: { value: true, type: true, format: true },
            });
            const byValue = new Map(existing.map((code) => [code.value, code]));
            const collision = part.some((value) => {
              if (byValue.has(value)) return true;
              const alias = retailEquivalent(value);
              const other = alias ? byValue.get(alias) : undefined;
              if (!other) return false;
              const incoming = descriptorByValue.get(value);
              return (
                ((incoming?.type || input.type) === "barcode" &&
                  ["upca", "ean13"].includes(incoming?.format || format)) ||
                (other.type === "barcode" &&
                  ["upca", "ean13"].includes(other.format))
              );
            });
            requireValue(
              !collision,
              "A code or equivalent UPC/EAN value already belongs to a batch. Use that existing batch, or register a distinct batch/carton code.",
              409,
            );
          }
          const batch = await tx.batch.create({
            data: {
              productId: input.productId,
              number: input.number,
              quantity: values.length,
              codeLevel: level,
              cartonCount: input.cartonCount,
              unitsPerCarton: input.unitsPerCarton,
              unitCount:
                physicalUnits || (level === "unit" ? values.length : 0),
              manufactured: new Date(input.manufactured),
              expires: new Date(input.expires),
              agency: manufacturer.agency,
              submissionStatus: "draft",
              approvalStatus: "pending",
              reviewReason:
                "Draft saved. Payment is required before submission to Admin.",
              activationFeeKobo: config.MANUFACTURER_BATCH_FEE_KOBO,
              paidAt:
                config.MANUFACTURER_BATCH_FEE_KOBO === 0 ? new Date() : null,
            },
          });
          for (let i = 0; i < values.length; i += 500)
            await tx.productCode.createMany({
              data: values.slice(i, i + 500).map((value) => ({
                value,
                batchId: batch.id,
                type: descriptorByValue.get(value)?.type || input.type,
                format: descriptorByValue.get(value)?.format || format,
                reference: descriptorByValue.get(value)?.reference || {
                  source:
                    input.existingCodes || input.qrImageIds
                      ? "values"
                      : "generated",
                },
                photoId: imageByValue.get(value)?.id,
              })),
            });
          requireValue(
            await tx.user.findFirst({
              where: { id: req.actor.id, status: "active" },
            }),
            "Manufacturer account is inactive.",
            403,
          );
          requireValue(
            await tx.certifyingBody.findFirst({
              where: { code: profile.agency, active: true },
            }),
            "Certifying body is inactive.",
            403,
          );
          await tx.auditLog.create({
            data: {
              actorId: req.actor.id,
              action: "batch.create",
              targetId: batch.id,
              details: {
                productId: product.id,
                registrationStatus: product.registrationStatus,
                quantity: values.length,
                codeLevel: level,
                cartonCount: input.cartonCount,
                unitsPerCarton: input.unitsPerCarton,
                unitCount: physicalUnits,
                approvalMode: "paid-admin-submission",
                codeSource: input.existingCodes
                  ? "existing-values"
                  : input.qrImageIds
                    ? "existing-images"
                    : "generated",
              },
            },
          });
          if (input.draftId)
            await tx.batchDraft.update({
              where: { id: input.draftId },
              data: { batchId: batch.id },
            });
          return batch;
        },
        { timeout: 120000 },
      );
    },
  );
  app.post(
    "/api/manufacturer/batches/:id/pay",
    { preHandler: authenticate },
    async (req) => {
      await approved(req);
      z.object({})
        .strict()
        .parse(req.body ?? {});
      return payAndSubmitBatch(req.actor.id, params(req).id, false);
    },
  );
  app.post(
    "/api/monitor/batches/:id/review",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["monitor"]);
      throw new ApiError(
        410,
        "Batch approval is no longer required. Verify the product registration once instead.",
      );
    },
  );
  app.get(
    "/api/monitor/batches/:id/codes",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["monitor", "admin"]);
      const batch = await db.batch.findUnique({
        where: { id: params(req).id },
      });
      requireValue(batch, "Batch not found.", 404);
      requireValue(
        req.actor.role === "admin" || batch.agency === req.actor.organization,
        "This batch belongs to another regulatory body.",
        403,
      );
      const { cursor } = z
        .object({ cursor: text(2048).optional() })
        .parse(req.query);
      const rows = await db.productCode.findMany({
        where: { batchId: batch.id },
        orderBy: { value: "asc" },
        take: 101,
        ...(cursor ? { cursor: { value: cursor }, skip: 1 } : {}),
      });
      return {
        items: rows.slice(0, 100).map((code) => ({
          ...code,
          photo: code.photoId ? photoUrl(code.photoId) : undefined,
        })),
        nextCursor: rows.length > 100 ? rows[99].value : null,
      };
    },
  );
  app.patch("/api/batches/:id", { preHandler: authenticate }, async (req) => {
    await approved(req);
    const input = z
      .object({ status: z.enum(["active", "recalled"]) })
      .strict()
      .parse(req.body);
    const result = await db.batch.updateMany({
      where: { id: params(req).id, product: { manufacturerId: req.actor.id } },
      data: input,
    });
    requireValue(result.count === 1, "Batch not found.", 404);
    return { ok: true };
  });
  app.patch("/api/codes/:id", { preHandler: authenticate }, async (req) => {
    await approved(req);
    const input = z.object({ blocked: z.boolean() }).strict().parse(req.body);
    const result = await db.productCode.updateMany({
      where: {
        value: z.object({ id: text(2048) }).parse(req.params).id,
        batch: { product: { manufacturerId: req.actor.id } },
      },
      data: input,
    });
    requireValue(result.count === 1, "Code not found.", 404);
    return { ok: true };
  });
  app.post(
    "/api/admin/manufacturers/:id/review",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["admin"]);
      const input = z
        .object({
          status: z.enum(["approved", "rejected"]),
          reason: text(2000).optional(),
          agency: agencyCode.optional(),
        })
        .strict()
        .parse(req.body);
      requireValue(
        input.status !== "rejected" || input.reason,
        "Enter a rejection reason.",
      );
      if (input.agency)
        requireValue(
          await activeAgency(input.agency),
          "Choose an active certifying body for product oversight.",
        );
      const manufacturerId = params(req).id;
      return db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Manufacturer" WHERE id=${manufacturerId} FOR UPDATE`;
        const manufacturer = await tx.manufacturer.findUnique({
          where: { id: manufacturerId },
        });
        requireValue(manufacturer, "Manufacturer not found.", 404);
        requireValue(
          req.actor.role === "admin" ||
            manufacturer.agency === req.actor.organization,
          "Only the manufacturer's assigned agency can review this application.",
          403,
        );
        requireValue(
          manufacturer.status === "pending",
          "This application has already been reviewed.",
          409,
        );
        requireValue(
          !input.agency ||
            input.agency === manufacturer.agency ||
            (await tx.product.count({ where: { manufacturerId } })) === 0,
          "Oversight cannot be reassigned once products exist.",
          409,
        );
        const approval =
          input.status === "approved"
            ? await issueNumber(
                tx,
                `${req.actor.organization || "ADMIN"}-APP-${new Date().getFullYear()}`,
              )
            : null;
        await tx.manufacturer.update({
          where: { id: manufacturerId },
          data: {
            status: input.status,
            ...(input.agency ? { agency: input.agency } : {}),
            reason: input.reason,
            approval,
            approvedBy: req.actor.id,
            approvedAt: input.status === "approved" ? new Date() : null,
          },
        });
        await tx.notification.create({
          data: {
            userId: manufacturerId,
            title: `Manufacturer application ${input.status}`,
            body: approval || input.reason!,
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: req.actor.id,
            action: "manufacturer.review",
            targetId: manufacturerId,
            details: input,
          },
        });
        return { approval };
      });
    },
  );
  app.post(
    "/api/monitor/issue-batch",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["admin"]);
      const input = z
        .object({ manufacturerId: publicId })
        .strict()
        .parse(req.body);
      requireValue(
        await db.manufacturer.findFirst({
          where: {
            id: input.manufacturerId,
            status: "approved",
            ...(req.actor.role === "monitor"
              ? { agency: req.actor.organization || "" }
              : {}),
          },
        }),
        "Choose an approved manufacturer.",
      );
      const d = new Date();
      return db.$transaction(async (tx) => {
        const number = await issueNumber(
          tx,
          `${req.actor.organization || "ADMIN"}-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`,
        );
        const issued = await tx.issuedBatch.create({
          data: { ...input, number, issuedBy: req.actor.id },
        });
        await tx.notification.create({
          data: {
            userId: input.manufacturerId,
            title: "Batch number issued",
            body: number,
          },
        });
        return issued;
      });
    },
  );
  app.patch(
    "/api/admin/users/:id",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["admin"]);
      const input = z
        .object({ status: z.enum(["active", "suspended"]) })
        .strict()
        .parse(req.body);
      requireValue(
        params(req).id !== req.actor.id,
        "You cannot suspend your own account.",
      );
      return db.$transaction(async (tx) => {
        const target = await tx.user.findUnique({
          where: { id: params(req).id },
        });
        requireValue(target, "Account not found.", 404);
        if (target.role === "admin") {
          const owner = await tx.user.findUnique({
            where: { id: req.actor.id },
          });
          requireValue(
            owner?.isSuperAdmin && owner.status === "active",
            "Only Super Admin can manage administrators.",
            403,
          );
          requireValue(
            !target.isSuperAdmin,
            "Super Admin accounts cannot be suspended here.",
            403,
          );
        }
        await tx.user.update({ where: { id: params(req).id }, data: input });
        if (input.status === "suspended")
          await tx.session.deleteMany({ where: { userId: params(req).id } });
        await tx.auditLog.create({
          data: {
            actorId: req.actor.id,
            action: "user.status",
            targetId: params(req).id,
            details: input,
          },
        });
        return { ok: true };
      });
    },
  );
  app.patch(
    "/api/admin/manufacturers/:id",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["admin"]);
      const input = z
        .object({ status: z.enum(["pending", "approved", "rejected"]) })
        .strict()
        .parse(req.body);
      return db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Manufacturer" WHERE id=${params(req).id} FOR UPDATE`;
        const current = await tx.manufacturer.findUniqueOrThrow({
          where: { id: params(req).id },
        });
        await tx.manufacturer.update({
          where: { id: params(req).id },
          data: {
            status: input.status,
            ...(input.status === "pending"
              ? { reason: null, approvedBy: null, approvedAt: null }
              : {}),
            approval:
              input.status === "approved"
                ? current.approval ||
                  (await issueNumber(
                    tx,
                    `ADMIN-APP-${new Date().getFullYear()}`,
                  ))
                : null,
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: req.actor.id,
            action: "manufacturer.status",
            targetId: params(req).id,
            details: input,
          },
        });
        await tx.notification.create({
          data: {
            userId: current.id,
            title: "Manufacturer status updated",
            body: `Your manufacturer account is ${input.status}.`,
          },
        });
        if (input.status === "pending") {
          const reviewers = await tx.user.findMany({
            where: {
              role: "monitor",
              organization: current.agency,
              status: "active",
            },
            select: { id: true },
          });
          if (reviewers.length)
            await tx.notification.createMany({
              data: reviewers.map((officer) => ({
                userId: officer.id,
                title: "Company returned for review",
                body: `${current.name} is awaiting another ${current.agency} review.`,
              })),
            });
        }
        return { ok: true };
      });
    },
  );
  app.patch(
    "/api/admin/reports/:id",
    { preHandler: authenticate },
    updateReportStatus,
  );
  app.patch(
    "/api/reports/:id/status",
    { preHandler: authenticate },
    updateReportStatus,
  );
  app.post("/api/admin/credits", { preHandler: authenticate }, async (req) => {
    allow(req, ["admin"]);
    const input = z
      .object({
        userId: publicId,
        amountKobo: amount,
        note: text(500),
        idempotencyKey: key,
      })
      .strict()
      .parse(req.body);
    return db.$transaction(async (tx) => {
      await lockWallets(tx, [input.userId]);
      const ref = `credit:${req.actor.id}:${input.idempotencyKey}`;
      const existing = await tx.walletTransaction.findUnique({
        where: {
          reference_userId_type: {
            reference: ref,
            userId: input.userId,
            type: "admin_credit",
          },
        },
      });
      if (existing) {
        requireValue(
          existing.amountKobo === input.amountKobo,
          "Request key already used.",
          409,
        );
        return { ok: true };
      }
      await credit(tx, input.userId, input.amountKobo);
      await tx.walletTransaction.create({
        data: {
          userId: input.userId,
          type: "admin_credit",
          amountKobo: input.amountKobo,
          note: input.note,
          reference: ref,
        },
      });
      await tx.notification.create({
        data: {
          userId: input.userId,
          title: "Wallet credited",
          body: input.note,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: req.actor.id,
          action: "wallet.credit",
          targetId: input.userId,
          details: { amountKobo: input.amountKobo, note: input.note },
        },
      });
      return { ok: true };
    });
  });
  app.post("/api/admin/adverts", { preHandler: authenticate }, async (req) => {
    allow(req, ["admin"]);
    const input = z
      .object({
        title: text(),
        body: text(5000),
        photoId: z.uuid().nullable().optional(),
      })
      .strict()
      .parse(req.body);
    return db.$transaction(async (tx) => {
      if (input.photoId) await ownPhotos(tx, req.actor.id, [input.photoId]);
      const advert = await tx.advert.create({ data: input });
      await tx.auditLog.create({
        data: {
          actorId: req.actor.id,
          action: "advert.create",
          targetId: advert.id,
        },
      });
      return advert;
    });
  });
  app.patch(
    "/api/admin/adverts/:id",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["admin"]);
      const input = z
        .object({
          active: z.boolean().optional(),
          title: text().optional(),
          body: text(5000).optional(),
          photoId: z.uuid().nullable().optional(),
        })
        .strict()
        .refine(
          (value) => Object.keys(value).length > 0,
          "Provide an advert change.",
        )
        .parse(req.body);
      return db.$transaction(async (tx) => {
        const current = await tx.advert.findUnique({
          where: { id: params(req).id },
        });
        requireValue(current, "Advert not found.", 404);
        if (input.photoId && input.photoId !== current.photoId)
          await ownPhotos(tx, req.actor.id, [input.photoId]);
        const advert = await tx.advert.update({
          where: { id: params(req).id },
          data: input,
        });
        await tx.auditLog.create({
          data: {
            actorId: req.actor.id,
            action: "advert.update",
            targetId: advert.id,
            details: { fields: Object.keys(input) },
          },
        });
        return advert;
      });
    },
  );
  app.post(
    "/api/admin/monitor-users",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["admin"]);
      const input = z
        .object({
          id: publicId.optional(),
          name: text(),
          email: z.email().transform((s) => s.toLowerCase()),
          phone: z
            .string()
            .regex(/^\+?[\d\s-]{10,15}$/)
            .transform((value) => value.replace(/[\s-]/g, "")),
          password: z.string().min(12).max(128),
          address: text(500),
          organization: agencyCode.default("NAFDAC"),
        })
        .strict()
        .parse(req.body);
      const { password, ...fields } = input;
      requireValue(
        await activeAgency(fields.organization),
        "Choose an active certifying body.",
      );
      return db.$transaction(async (tx) => {
        let accountId = fields.id;
        for (let attempt = 0; !accountId && attempt < 30; attempt++) {
          const candidate = String(randomInt(100000, 1000000));
          if (!(await tx.user.findUnique({ where: { id: candidate } })))
            accountId = candidate;
        }
        requireValue(
          accountId,
          "Could not allocate an account ID. Try again.",
          409,
        );
        const user = await tx.user.create({
          data: {
            ...fields,
            id: accountId,
            role: "monitor",
            mustChangePassword: true,
            passwordHash: await hashPassword(password),
            wallet: { create: {} },
          },
          select: publicUserSelect,
        });
        await tx.auditLog.create({
          data: {
            actorId: req.actor.id,
            action: "monitor.create",
            targetId: user.id,
          },
        });
        return user;
      });
    },
  );
}
