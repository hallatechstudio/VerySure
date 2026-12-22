import { db } from "./db.js";
import type { FastifyInstance } from "fastify";
import { authenticate } from "./auth.js";
import { config } from "./config.js";
import { signPhoto } from "./security.js";
import { productDto } from "./workspace.js";
import { z } from "zod";
export const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  address: true,
  role: true,
  status: true,
  company: true,
  organization: true,
  locationEnabled: true,
  mustChangePassword: true,
  isSuperAdmin: true,
} as const;
export function verificationDto(v: {
  createdAt: Date;
  latitude: number | null;
  longitude: number | null;
  [key: string]: unknown;
}) {
  const { createdAt, latitude, longitude, ...rest } = v;
  return {
    ...rest,
    date: createdAt.toISOString(),
    location:
      latitude !== null && longitude !== null
        ? { latitude, longitude }
        : undefined,
  };
}
export function photoUrl(photoId: string) {
  const expires = Math.floor(Date.now() / 1000) + 600;
  return `${config.PUBLIC_API_URL}/api/photos/${photoId}?expires=${expires}&signature=${signPhoto(photoId, expires)}`;
}
export async function stateRoutes(app: FastifyInstance) {
  app.get("/api/state", { preHandler: authenticate }, async (req) => {
    const actor = req.actor;
    if (actor.mustChangePassword) {
      const user = await db.user.findUniqueOrThrow({
        where: { id: actor.id },
        select: publicUserSelect,
      });
      return {
        actorId: actor.id,
        users: [user],
        manufacturers: [],
        products: [],
        batches: [],
        codes: [],
        wallets: {},
        transactions: [],
        reports: [],
        messages: [],
        notifications: [],
        payments: [],
        adverts: [],
        issuedBatches: [],
        verifications: [],
        manufacturerBatchFeeKobo: config.MANUFACTURER_BATCH_FEE_KOBO,
        paymentProvider: config.PAYMENT_PROVIDER,
        demoOtp: false,
        demoPayments: false,
        paymentTestMode: false,
      };
    }
    const admin = actor.role === "admin";
    const monitor = actor.role === "monitor";
    const oversight = admin || monitor;
    const manufacturer = actor.role === "manufacturer";
    const recent = { orderBy: { createdAt: "desc" as const }, take: 100 };
    const verifications = monitor
      ? []
      : await db.verification.findMany({
          where: oversight
            ? admin
              ? {}
              : {
                  product: {
                    manufacturer: { agency: actor.organization || "" },
                  },
                  verdict: { in: ["FAKE", "UNKNOWN"] },
                }
            : { userId: actor.id },
          ...recent,
        });
    const productIds = verifications
      .map((v) => v.productId)
      .filter((v): v is string => !!v);
    const products = await db.product.findMany({
      where: oversight
        ? monitor
          ? { manufacturer: { agency: actor.organization || "" } }
          : {}
        : {
            OR: [
              { id: { in: productIds } },
              ...(manufacturer ? [{ manufacturerId: actor.id }] : []),
            ],
          },
      take: 500,
    });
    const batches = await db.batch.findMany({
      where: {
        productId: { in: products.map((p) => p.id) },
        ...(monitor
          ? { agency: actor.organization || "", submissionStatus: "submitted" }
          : {}),
      },
      include: {
        _count: {
          select: { codes: { where: { type: { in: ["qr", "barcode"] } } } },
        },
      },
      ...recent,
    });
    const [
      users,
      manufacturers,
      codes,
      wallet,
      transactions,
      reports,
      messages,
      notifications,
      payments,
      adverts,
      issuedBatches,
    ] = await Promise.all([
      db.user.findMany({
        where: admin
          ? {}
          : monitor
            ? {
                OR: [
                  { id: actor.id },
                  { id: { in: verifications.map((v) => v.userId) } },
                  {
                    role: "manufacturer",
                    manufacturer: { agency: actor.organization || "" },
                  },
                ],
              }
            : { id: actor.id },
        select: publicUserSelect,
        take: 500,
      }),
      db.manufacturer.findMany({
        where: oversight
          ? monitor
            ? { agency: actor.organization || "" }
            : {}
          : {
              OR: [
                { status: "approved" },
                { id: actor.id },
                { products: { some: { id: { in: productIds } } } },
              ],
            },
        take: 500,
      }),
      manufacturer
        ? db.productCode.findMany({
            where: { batch: { product: { manufacturerId: actor.id } } },
            take: 100,
            orderBy: { batch: { createdAt: "desc" } },
          })
        : Promise.resolve([]),
      db.wallet.findUniqueOrThrow({ where: { userId: actor.id } }),
      db.walletTransaction.findMany({ where: { userId: actor.id }, ...recent }),
      db.report.findMany({
        where: oversight
          ? monitor
            ? { agency: actor.organization || "" }
            : {}
          : { userId: actor.id },
        ...recent,
      }),
      db.message.findMany({
        where: manufacturer
          ? { manufacturerId: actor.id }
          : { userId: actor.id },
        ...recent,
      }),
      db.notification.findMany({ where: { userId: actor.id }, ...recent }),
      db.payment.findMany({ where: { userId: actor.id }, ...recent }),
      db.advert.findMany({ where: admin ? {} : { active: true }, ...recent }),
      db.issuedBatch.findMany({
        where: oversight
          ? monitor
            ? { manufacturer: { agency: actor.organization || "" } }
            : {}
          : { manufacturerId: actor.id },
        ...recent,
      }),
    ]);
    const ownVerdicts =
      !oversight && !manufacturer
        ? await db.verification.groupBy({
            by: ["verdict"],
            where: { userId: actor.id },
            _count: true,
          })
        : [];
    const stats = admin
      ? {
          users: await db.user.count(),
          manufacturers: await db.manufacturer.count(),
          products: await db.product.count(),
          verifications: await db.verification.count(),
          reports: await db.report.count(),
          openReports: await db.report.count({ where: { status: "open" } }),
          unreadNotifications: await db.notification.count({
            where: { userId: actor.id, read: false },
          }),
        }
      : {
          checks: ownVerdicts.reduce((total, item) => total + item._count, 0),
          genuine:
            ownVerdicts.find((item) => item.verdict === "GENUINE")?._count ?? 0,
          unreadNotifications: await db.notification.count({
            where: { userId: actor.id, read: false },
          }),
        };
    return {
      actorId: actor.id,
      manufacturerBatchFeeKobo: config.MANUFACTURER_BATCH_FEE_KOBO,
      paymentProvider: config.PAYMENT_PROVIDER,
      paymentTestMode:
        config.PAYMENT_PROVIDER === "paystack" &&
        config.PAYSTACK_SECRET_KEY?.startsWith("sk_test_"),
      demoOtp: config.OTP_PROVIDER === "demo",
      demoPayments:
        config.PAYMENT_PROVIDER === "demo" && config.ALLOW_DEMO_PAYMENTS,
      stats,
      users,
      manufacturers: manufacturers.map((m) => ({
        id: m.id,
        name: m.name,
        rc: m.rc,
        category: m.category,
        agency: m.agency,
        status: m.status,
        approval: m.approval,
        reason: oversight || m.id === actor.id ? m.reason : undefined,
        documentPhotoIds:
          admin || m.id === actor.id ? m.documentPhotoIds : undefined,
        documents:
          admin || m.id === actor.id
            ? m.documentPhotoIds.map(photoUrl)
            : undefined,
      })),
      products: products.map(productDto),
      batches: batches.map(({ _count, ...b }) => ({
        ...b,
        ...(!admin &&
        !(
          manufacturer &&
          products.some(
            (product) =>
              product.id === b.productId && product.manufacturerId === actor.id,
          )
        )
          ? {
              activationFeeKobo: undefined,
              paidAt: undefined,
              cartonCount: undefined,
              unitsPerCarton: undefined,
              unitCount: undefined,
            }
          : {}),
        codeCount: _count.codes,
        qrCount: _count.codes,
        manufactured: b.manufactured.toISOString().slice(0, 10),
        expires: b.expires.toISOString().slice(0, 10),
      })),
      codes: codes.map((code) => ({
        ...code,
        photo: code.photoId ? photoUrl(code.photoId) : undefined,
      })),
      wallets: { [actor.id]: wallet },
      verifications: verifications.map(verificationDto),
      transactions: transactions.map(({ createdAt, ...t }) => ({
        ...t,
        date: createdAt.toISOString(),
      })),
      reports: reports.map(
        ({ createdAt, latitude, longitude, photoId, ...r }) => ({
          ...r,
          assignedToId: oversight ? r.assignedToId : undefined,
          date: createdAt.toISOString(),
          photo: photoId ? photoUrl(photoId) : undefined,
          location:
            latitude !== null && longitude !== null
              ? { latitude, longitude }
              : undefined,
        }),
      ),
      messages: messages.map(({ createdAt, ...m }) => ({
        ...m,
        date: createdAt.toISOString(),
      })),
      notifications: notifications.map(({ createdAt, ...n }) => ({
        ...n,
        date: createdAt.toISOString(),
      })),
      payments: payments.map(({ createdAt, ...p }) => ({
        ...p,
        date: createdAt.toISOString(),
      })),
      adverts: adverts.map((item) => ({
        ...item,
        photo: item.photoId ? photoUrl(item.photoId) : undefined,
      })),
      issuedBatches,
    };
  });
  app.get("/api/history", { preHandler: authenticate }, async (req) => {
    const query = z
      .object({
        cursor: z.string().uuid().optional(),
        search: z.string().trim().max(100).default(""),
        verdict: z.enum(["GENUINE", "FAKE", "UNKNOWN", "UNCONFIRMED"]).optional(),
      })
      .parse(req.query);
    const rows = await db.verification.findMany({
      where: {
        userId: req.actor.id,
        ...(query.verdict ? { verdict: query.verdict === "UNCONFIRMED" ? { in: ["FAKE", "UNKNOWN"] as ("FAKE" | "UNKNOWN")[] } : query.verdict } : {}),
        ...(query.search
          ? {
              OR: [
                {
                  productName: {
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
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 51,
      include: { product: { include: { manufacturer: true } }, batch: true },
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    return {
      items: rows.slice(0, 50).map(({ product, batch, ...record }) => ({
        ...verificationDto(record),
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
      })),
      nextCursor: rows.length > 50 ? rows[49].id : null,
    };
  });
}
