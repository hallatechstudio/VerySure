import { randomBytes, randomUUID, createHmac, randomInt } from "node:crypto";
import { mkdir, writeFile, readFile, unlink } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import jsQrModule from "jsqr";
import type { QRCode, Options as QrOptions } from "jsqr";
import { z } from "zod";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { db } from "./db.js";
import { authenticate, allow } from "./auth.js";
import { config, uploadDir } from "./config.js";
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
  text,
} from "./validation.js";
import { credit, lockWallets, settlePayment, verifyProduct } from "./wallet.js";
import { initiateCheckout } from "./providers.js";
import { verificationDto, publicUserSelect, photoUrl } from "./state.js";
import { issueNumber } from "./identifiers.js";
import { ownPhotos, productInput, productDto } from "./workspace.js";
import { commandId } from "./commands.js";
import { activeAgency, agencyCode } from "./certifying-bodies.js";
const decodeQr = jsQrModule as unknown as (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options?: QrOptions,
) => QRCode | null;
const params = (req: FastifyRequest) => z.object({ id }).parse(req.params);
async function updateReportStatus(req: FastifyRequest) {
  allow(req, ["admin", "monitor"]);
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
    "Your manufacturer account must be approved by its active certifying body first.",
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
        code: text(2048),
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
      const storageKey = `${randomUUID()}.jpg`;
      if (config.PHOTO_STORAGE === "database") {
        const photo = await db.photo.create({
          data: {
            userId: req.actor.id,
            storageKey,
            data: new Uint8Array(buffer),
          },
        });
        return { photoId: photo.id, url: photoUrl(photo.id) };
      }
      await mkdir(uploadDir, { recursive: true });
      const target = path.join(uploadDir, storageKey);
      await writeFile(target, buffer, { flag: "wx" });
      try {
        const photo = await db.photo.create({
          data: { userId: req.actor.id, storageKey },
        });
        return { photoId: photo.id, url: photoUrl(photo.id) };
      } catch (error) {
        await unlink(target).catch(() => {});
        throw error;
      }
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
    reply.header("Cache-Control", "private, no-store").type("image/jpeg");
    if (photo.data) return Buffer.from(photo.data);
    return readFile(path.join(uploadDir, photo.storageKey));
  });
  app.post("/api/reports", { preHandler: authenticate }, async (req) => {
    const input = z
      .object({
        product: text(),
        code: z.string().trim().max(2048).default(""),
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
          where: { id: input.photoId, userId: req.actor.id },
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
      const knownCode = await tx.productCode.findFirst({
        where: {
          OR: [
            { value: input.code },
            ...(/^VS-[A-Z0-9-]+$/i.test(input.code)
              ? [{ value: input.code.toUpperCase() }]
              : []),
          ],
        },
        select: { batch: { select: { agency: true } } },
      });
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
      const value = text(2048).parse(decoded.data);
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
  app.post("/api/batches", { preHandler: authenticate }, async (req) => {
    const manufacturer = await approved(req);
    const input = z
      .object({
        productId: id,
        number: text(),
        quantity: z.number().int().min(1).max(5000),
        manufactured: date,
        expires: date,
        type: z.literal("qr").default("qr"),
        qrImageIds: z.array(z.uuid()).min(1).max(5000).optional(),
      })
      .strict()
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
    const generatedPrefix = randomBytes(5).toString("hex").toUpperCase();
    const images = input.qrImageIds
      ? await db.photo.findMany({
          where: {
            id: { in: input.qrImageIds },
            userId: req.actor.id,
            qrValue: { not: null },
          },
        })
      : [];
    if (input.qrImageIds)
      requireValue(
        images.length === input.qrImageIds.length,
        "Choose QR images uploaded by your account.",
      );
    const values =
      (input.qrImageIds
        ? input.qrImageIds.map(
            (imageId) => images.find((image) => image.id === imageId)!.qrValue!,
          )
        : undefined) ??
      Array.from(
        { length: input.quantity },
        (_, i) => `VS-${generatedPrefix}-${String(i + 1).padStart(4, "0")}`,
      );
    requireValue(
      values.length === input.quantity &&
        new Set(values).size === values.length,
      "Provide exactly one unique code per unit.",
    );
    return db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Product" WHERE id=${input.productId} FOR UPDATE`;
        requireValue(
          await tx.product.findFirst({
            where: { id: input.productId, manufacturerId: req.actor.id },
          }),
          "Product not found.",
          404,
        );
        const profile = await tx.manufacturer.findUniqueOrThrow({
          where: { id: req.actor.id },
        });
        requireValue(
          profile.status === "approved",
          "Manufacturer approval is required.",
          403,
        );
        const batch = await tx.batch.create({
          data: {
            productId: input.productId,
            number: input.number,
            quantity: input.quantity,
            manufactured: new Date(input.manufactured),
            expires: new Date(input.expires),
            agency: manufacturer.agency,
            approvalStatus: "pending",
            activationFeeKobo: config.MANUFACTURER_BATCH_FEE_KOBO,
          },
        });
        for (let i = 0; i < values.length; i += 500)
          await tx.productCode.createMany({
            data: values.slice(i, i + 500).map((value) => ({
              value,
              batchId: batch.id,
              type: input.type,
              photoId: images.find((image) => image.qrValue === value)?.id,
            })),
          });
        const reviewers = await tx.user.findMany({
          where: {
            role: "monitor",
            organization: manufacturer.agency,
            status: "active",
          },
          select: { id: true },
        });
        if (reviewers.length)
          await tx.notification.createMany({
            data: reviewers.map((reviewer) => ({
              userId: reviewer.id,
              title: "QR batch awaiting approval",
              body: `${input.number}: ${input.quantity} QR codes submitted to ${manufacturer.agency}.`,
            })),
          });
        return batch;
      },
      { timeout: 30000 },
    );
  });
  app.post(
    "/api/manufacturer/batches/:id/pay",
    { preHandler: authenticate },
    async (req) => {
      await approved(req);
      z.object({})
        .strict()
        .parse(req.body ?? {});
      return db.$transaction(async (tx) => {
        await lockWallets(tx, [req.actor.id]);
        const batchId = params(req).id;
        await tx.$queryRaw`SELECT id FROM "Batch" WHERE id=${batchId} FOR UPDATE`;
        const batch = await tx.batch.findFirst({
          where: { id: batchId, product: { manufacturerId: req.actor.id } },
        });
        requireValue(batch, "Batch not found.", 404);
        if (batch.paidAt || batch.activationFeeKobo === 0)
          return { alreadyPaid: true, chargedKobo: 0 };
        requireValue(
          batch.approvalStatus === "approved",
          "Your certifying body must approve this batch before you pay.",
          409,
        );
        requireValue(
          batch.status === "active",
          "Recalled batches cannot be activated.",
          409,
        );
        const debit = await tx.wallet.updateMany({
          where: {
            userId: req.actor.id,
            balanceKobo: { gte: batch.activationFeeKobo },
          },
          data: { balanceKobo: { decrement: batch.activationFeeKobo } },
        });
        requireValue(
          debit.count === 1,
          "Insufficient manufacturer wallet balance. Add money to activate this approved batch.",
          402,
        );
        await tx.walletTransaction.create({
          data: {
            userId: req.actor.id,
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
            actorId: req.actor.id,
            action: "batch.paid",
            targetId: batch.id,
            details: { amountKobo: batch.activationFeeKobo },
          },
        });
        await tx.notification.create({
          data: {
            userId: req.actor.id,
            title: "QR batch activated",
            body: `${batch.number}: payment received. Its QR codes are now available for free verification.`,
          },
        });
        return { alreadyPaid: false, chargedKobo: batch.activationFeeKobo };
      });
    },
  );
  app.post(
    "/api/monitor/batches/:id/review",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["monitor"]);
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
        const batchId = params(req).id;
        await tx.$queryRaw`SELECT id FROM "Batch" WHERE id=${batchId} FOR UPDATE`;
        const batch = await tx.batch.findUnique({
          where: { id: batchId },
          include: { product: true },
        });
        requireValue(batch, "Batch not found.", 404);
        requireValue(
          batch.agency === req.actor.organization,
          "Only the assigned regulatory body can review this QR batch.",
          403,
        );
        requireValue(
          (await tx.productCode.count({ where: { batchId, type: "qr" } })) > 0,
          "This legacy batch has no QR codes to approve. The manufacturer must submit a QR batch.",
        );
        requireValue(
          batch.approvalStatus === "pending",
          "This QR batch has already been reviewed.",
          409,
        );
        await tx.batch.update({
          where: { id: batchId },
          data: {
            approvalStatus: input.status,
            reviewReason: input.reason,
            reviewedBy: req.actor.id,
            reviewedAt: new Date(),
          },
        });
        await tx.notification.create({
          data: {
            userId: batch.product.manufacturerId,
            title: `QR batch ${input.status}`,
            body: `${batch.number}: ${input.reason || `approved by ${batch.agency}`}.`,
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: req.actor.id,
            action: "batch.review",
            targetId: batchId,
            details: input,
          },
        });
        return { ok: true };
      });
    },
  );
  app.get(
    "/api/monitor/batches/:id/codes",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["monitor"]);
      const batch = await db.batch.findUnique({
        where: { id: params(req).id },
      });
      requireValue(batch, "Batch not found.", 404);
      requireValue(
        batch.agency === req.actor.organization,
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
    "/api/monitor/manufacturers/:id/review",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["monitor", "admin"]);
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
      allow(req, ["monitor", "admin"]);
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
