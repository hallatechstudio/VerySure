ALTER TYPE "Role" ADD VALUE 'wholesaler';
ALTER TYPE "CodeType" ADD VALUE 'qr';
ALTER TABLE "Manufacturer" ADD COLUMN "agency" TEXT NOT NULL DEFAULT 'NAFDAC';
UPDATE "Manufacturer" SET "agency" = 'SON' WHERE "approval" LIKE 'SON-%';
ALTER TABLE "Photo" ADD COLUMN "qrValue" TEXT;
ALTER TABLE "ProductCode" ADD COLUMN "photoId" TEXT;
ALTER TABLE "ProductCode" ADD CONSTRAINT "ProductCode_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "Photo"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Batch"
  ADD COLUMN "agency" TEXT NOT NULL DEFAULT 'NAFDAC',
  ADD COLUMN "approvalStatus" "ManufacturerStatus" NOT NULL DEFAULT 'pending',
  ADD COLUMN "reviewReason" TEXT,
  ADD COLUMN "reviewedBy" TEXT,
  ADD COLUMN "reviewedAt" TIMESTAMP(3);
-- Existing batches also require an explicit regulatory decision under the new policy.
UPDATE "Batch" SET "agency" = 'SON' WHERE "number" LIKE 'SON-%';
