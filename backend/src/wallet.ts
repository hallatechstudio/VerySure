import { canonicalCodeValue } from "./product-codes.js";
import { db, type Tx } from "./db.js";
import { requireValue } from "./security.js";
const MAX_BALANCE = 2_000_000_000;
export async function lockWallets(tx: Tx, userIds: string[]) {
  // Stable lock order prevents transfer deadlocks; all billing paths use these rows.
  for (const userId of [...new Set(userIds)].sort())
    await tx.$queryRaw`SELECT "userId" FROM "Wallet" WHERE "userId"=${userId} FOR UPDATE`;
}
export async function credit(tx: Tx, userId: string, amountKobo: number) {
  const result = await tx.wallet.updateMany({
    where: { userId, balanceKobo: { lte: MAX_BALANCE - amountKobo } },
    data: { balanceKobo: { increment: amountKobo } },
  });
  requireValue(
    result.count === 1,
    "Wallet credit would exceed the supported balance limit.",
    409,
  );
}
export async function verifyProduct(
  userId: string,
  code: string,
  idempotencyKey: string,
  location?: { latitude: number; longitude: number },
) {
  return db.$transaction(
    async (tx) => {
      await lockWallets(tx, [userId]);
      const existing = await tx.verification.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey } },
      });
      if (existing) {
        requireValue(
          existing.code === code,
          "This request key was already used for another scan.",
          409,
        );
        return existing;
      }
      const include = {
        batch: {
          include: {
            product: {
              include: {
                manufacturer: {
                  include: { user: { select: { status: true } } },
                },
              },
            },
          },
        },
      } as const;
      const canonical=await canonicalCodeValue(tx,code);
      const record=canonical ? await tx.productCode.findUnique({where:{value:canonical},include}) : null;
      let verdict: "GENUINE" | "FAKE" | "UNKNOWN" = "UNKNOWN";
      let reason =
        "We could not match this code to a product record. Authenticity is unconfirmed.";
      if (record) {
        if (!["qr", "barcode"].includes(record.type)) {
          reason =
            "This code format is not supported for verification. Ask the manufacturer for a registered QR code or barcode.";
        } else if (record.batch.product.registrationStatus !== "approved") {
          reason =
            "This product registration has not been verified. Authenticity cannot yet be confirmed.";
        } else if (record.batch.approvalStatus !== "approved") {
          reason =
            "This batch is awaiting submission or approval. Authenticity cannot yet be confirmed.";
        } else if (record.batch.expires.getTime() + 86400000 <= Date.now()) {
          reason =
            "This production batch has expired. Do not use this product.";
        } else if (record.batch.manufactured.getTime() > Date.now()) {
          reason =
            "This batch's manufacture date is in the future. Authenticity cannot yet be confirmed.";
        } else if (record.batch.product.manufacturer.user.status !== "active") {
          reason =
            "This manufacturer's account is not currently active. Authenticity cannot be confirmed.";
        } else if (
          record.batch.activationFeeKobo > 0 &&
          !record.batch.paidAt &&
          !record.blocked &&
          record.batch.status !== "recalled"
        ) {
          reason =
            "The manufacturer has not activated this approved QR batch yet. Verification remains free; please contact the manufacturer.";
        } else {
          reason = record.blocked
            ? "This product code has been blocked."
            : record.batch.status === "recalled"
              ? "This production batch has been recalled."
              : record.batch.product.manufacturer.status !== "approved"
                ? "The manufacturer is not approved."
                : "";
          verdict = reason ? "FAKE" : "GENUINE";
          if (!reason)
            reason =
              "This code matches a registered product from an approved manufacturer.";
        }
      }
      const verification = await tx.verification.create({
        data: {
          userId,
          code,
          idempotencyKey,
          verdict,
          reason,
          chargedKobo: 0,
          productName: record?.batch.product.name,
          productId: record?.batch.productId,
          batchId: record?.batchId,
          latitude: location?.latitude,
          longitude: location?.longitude,
        },
      });
      return verification;
    },
    { timeout: 15000 },
  );
}
export async function sendMoney(
  userId: string,
  recipientId: string,
  amountKobo: number,
  idempotencyKey: string,
) {
  requireValue(
    userId !== recipientId,
    "Choose another user to receive this transfer.",
  );
  return db.$transaction(
    async (tx) => {
      await lockWallets(tx, [userId, recipientId]);
      const existing = await tx.transfer.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey } },
      });
      if (existing) {
        requireValue(
          existing.recipientId === recipientId &&
            existing.amountKobo === amountKobo,
          "This request key was already used for a different transfer.",
          409,
        );
        return existing;
      }
      const recipient = await tx.user.findUnique({
        where: { id: recipientId },
      });
      requireValue(
        recipient?.status === "active",
        "No active user has that Verysure ID.",
        404,
      );
      const debit = await tx.wallet.updateMany({
        where: { userId, balanceKobo: { gte: amountKobo } },
        data: { balanceKobo: { decrement: amountKobo } },
      });
      requireValue(debit.count === 1, "Insufficient wallet balance.", 402);
      await credit(tx, recipientId, amountKobo);
      const transfer = await tx.transfer.create({
        data: { userId, recipientId, amountKobo, idempotencyKey },
      });
      await tx.walletTransaction.createMany({
        data: [
          {
            userId,
            type: "transfer_out",
            amountKobo: -amountKobo,
            note: `Transfer to ${recipientId}`,
            reference: transfer.id,
          },
          {
            userId: recipientId,
            type: "transfer_in",
            amountKobo,
            note: `Transfer from ${userId}`,
            reference: transfer.id,
          },
        ],
      });
      await tx.notification.create({
        data: {
          userId: recipientId,
          title: "Transfer received",
          body: `₦${(amountKobo / 100).toFixed(2)} received from ${userId}.`,
        },
      });
      return transfer;
    },
    { timeout: 15000 },
  );
}
export async function settlePayment(
  paymentId: string,
  expected?: { amountKobo: number; externalRef?: string },
) {
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Payment" WHERE id=${paymentId} FOR UPDATE`;
      const payment = await tx.payment.findUnique({ where: { id: paymentId } });
      requireValue(payment, "Payment not found.", 404);
      if (expected)
        requireValue(
          payment.amountKobo === expected.amountKobo &&
            (!payment.externalRef ||
              payment.externalRef === expected.externalRef),
          "Payment settlement does not match the expected amount/reference.",
          409,
        );
      if (payment.status === "settled") return { alreadySettled: true };
      requireValue(
        payment.status === "pending",
        "Cancelled payments cannot be settled.",
        409,
      );
      await lockWallets(tx, [payment.userId]);
      await credit(tx, payment.userId, payment.amountKobo);
      await tx.payment.update({
        where: { id: paymentId },
        data: { status: "settled", settledAt: new Date() },
      });
      await tx.walletTransaction.create({
        data: {
          userId: payment.userId,
          type: "topup",
          amountKobo: payment.amountKobo,
          reference: payment.id,
          note:
            payment.provider === "demo"
              ? "Demo payment top-up"
              : "Wallet top-up",
        },
      });
      await tx.notification.create({
        data: {
          userId: payment.userId,
          title: "Wallet credited",
          body: `₦${(payment.amountKobo / 100).toFixed(2)} added to your wallet.`,
        },
      });
      return { alreadySettled: false };
    },
    { timeout: 15000 },
  );
}
