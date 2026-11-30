-- Pricing starts with new submissions. Existing batches are not charged retroactively.
ALTER TABLE "Batch" ADD COLUMN "activationFeeKobo" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "paidAt" TIMESTAMP(3);
ALTER TABLE "Batch" ALTER COLUMN "activationFeeKobo" SET DEFAULT 100000;
ALTER TABLE "Batch" ADD CONSTRAINT "batch_activation_fee_nonnegative"
  CHECK ("activationFeeKobo" >= 0);
