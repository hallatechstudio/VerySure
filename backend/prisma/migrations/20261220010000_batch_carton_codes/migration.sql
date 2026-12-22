ALTER TABLE "Batch" ADD COLUMN "codeLevel" TEXT NOT NULL DEFAULT 'unit', ADD COLUMN "cartonCount" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "unitsPerCarton" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "unitCount" INTEGER NOT NULL DEFAULT 0;
UPDATE "Batch" SET "unitCount" = quantity;
ALTER TABLE "ProductCode" ADD COLUMN "format" TEXT NOT NULL DEFAULT 'qrcode', ADD COLUMN "reference" JSONB NOT NULL DEFAULT '{}';
UPDATE "ProductCode" SET "format" = 'code128' WHERE type = 'barcode';
ALTER TABLE "Batch" ADD CONSTRAINT "Batch_codeLevel_check" CHECK ("codeLevel" IN ('batch','carton','unit')), ADD CONSTRAINT "Batch_counts_check" CHECK ("cartonCount" >= 0 AND "unitsPerCarton" >= 0 AND "unitCount" >= 0);
