import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "./db.js";
import { authenticate, allow } from "./auth.js";
import { id, publicId } from "./validation.js";
import { requireValue } from "./security.js";

const filters = z.object({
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
  balance: z.enum(["funded", "empty"]).optional(),
});
async function where(query: z.infer<typeof filters>) {
  const agencies = await db.certifyingBody.findMany({ select: { code: true } });
  return {
    ...(query.role ? { role: query.role } : {}),
    ...(query.status ? { status: query.status } : {}),
    AND: [
      {
        OR: [
          { role: { not: "monitor" as const } },
          { organization: { in: agencies.map((body) => body.code) } },
        ],
      },
      ...(query.search
        ? [
            {
              OR: [
                {
                  name: {
                    contains: query.search,
                    mode: "insensitive" as const,
                  },
                },
                {
                  email: {
                    contains: query.search,
                    mode: "insensitive" as const,
                  },
                },
                { id: query.search },
              ],
            },
          ]
        : []),
      ...(query.balance === "funded"
        ? [{ wallet: { is: { balanceKobo: { gt: 0 } } } }]
        : []),
      ...(query.balance === "empty"
        ? [
            {
              OR: [
                { wallet: { is: null } },
                { wallet: { is: { balanceKobo: 0 } } },
              ],
            },
          ]
        : []),
    ],
  };
}
const accountSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  status: true,
  organization: true,
  wallet: { select: { balanceKobo: true } },
} as const;

export async function adminWalletRoutes(app: FastifyInstance) {
  app.get("/api/admin/wallets", { preHandler: authenticate }, async (req) => {
    allow(req, ["admin"]);
    const query = filters
      .extend({ cursor: publicId.optional() })
      .parse(req.query);
    const match = await where(query);
    const [items, total] = await db.$transaction(
      [
        db.user.findMany({
          where: match,
          select: accountSelect,
          orderBy: { id: "asc" },
          take: 51,
          ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
        }),
        db.user.count({ where: match }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return {
      items: items.slice(0, 50),
      total,
      nextCursor: items.length > 50 ? items[49].id : null,
    };
  });

  app.get(
    "/api/admin/wallets/summary",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["admin"]);
      const match = await where(filters.parse(req.query));
      const [accounts, funded, totals] = await db.$transaction(
        [
          db.user.count({ where: match }),
          db.user.count({
            where: {
              AND: [match, { wallet: { is: { balanceKobo: { gt: 0 } } } }],
            },
          }),
          db.wallet.aggregate({
            where: { user: { is: match } },
            _sum: { balanceKobo: true },
          }),
        ],
        { isolationLevel: "RepeatableRead" },
      );
      return {
        accounts,
        funded,
        empty: accounts - funded,
        balanceKobo: totals._sum.balanceKobo ?? 0,
      };
    },
  );

  app.get(
    "/api/admin/wallets/:userId/transactions",
    { preHandler: authenticate },
    async (req) => {
      allow(req, ["admin"]);
      const { userId } = z.object({ userId: publicId }).parse(req.params);
      const query = z
        .object({
          cursor: id.optional(),
          type: z
            .enum([
              "charge",
              "topup",
              "transfer_in",
              "transfer_out",
              "admin_credit",
            ])
            .optional(),
        })
        .parse(req.query);
      const account = await db.user.findFirst({
        where: { id: userId, ...(await where({ search: "" })) },
        select: accountSelect,
      });
      requireValue(account, "User account not found.", 404);
      const match = { userId, ...(query.type ? { type: query.type } : {}) };
      const [items, total] = await db.$transaction(
        [
          db.walletTransaction.findMany({
            where: match,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: 51,
            ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
          }),
          db.walletTransaction.count({ where: match }),
        ],
        { isolationLevel: "RepeatableRead" },
      );
      return {
        account,
        items: items.slice(0, 50),
        total,
        nextCursor: items.length > 50 ? items[49].id : null,
      };
    },
  );
}
