ALTER TABLE "User" ADD COLUMN "serviceTrialUsed" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD CONSTRAINT "User_serviceTrialUsed_check" CHECK ("serviceTrialUsed" BETWEEN 0 AND 3);
CREATE TABLE "ServiceCheck" (
 "id" TEXT NOT NULL,
 "userId" TEXT NOT NULL,
 "idempotencyKey" TEXT NOT NULL,
 "requestHash" TEXT NOT NULL,
 "result" JSONB NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "ServiceCheck_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ServiceCheck_userId_idempotencyKey_key" ON "ServiceCheck"("userId", "idempotencyKey");
ALTER TABLE "ServiceCheck" ADD CONSTRAINT "ServiceCheck_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
