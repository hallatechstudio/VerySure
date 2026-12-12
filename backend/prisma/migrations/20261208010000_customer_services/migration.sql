CREATE TABLE "ServiceMembership" (
  "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE,
  "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "ServiceOrder" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "amountKobo" INTEGER NOT NULL CHECK ("amountKobo" > 0),
  "status" "PaymentStatus" NOT NULL DEFAULT 'pending',
  "checkoutUrl" TEXT,
  "idempotencyKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "settledAt" TIMESTAMP(3),
  UNIQUE ("userId", "idempotencyKey")
);
