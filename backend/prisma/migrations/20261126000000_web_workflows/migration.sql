ALTER TABLE "Manufacturer" ADD COLUMN "documentPhotoIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Product"
 ADD COLUMN "sizeValue" TEXT NOT NULL DEFAULT '',
 ADD COLUMN "sizeUnit" TEXT NOT NULL DEFAULT '',
 ADD COLUMN "country" TEXT NOT NULL DEFAULT '',
 ADD COLUMN "ingredients" JSONB NOT NULL DEFAULT '[]',
 ADD COLUMN "allergens" TEXT NOT NULL DEFAULT '',
 ADD COLUMN "specialChemicals" TEXT NOT NULL DEFAULT '',
 ADD COLUMN "referencePhotoIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Report" ADD COLUMN "assignedToId" TEXT;
CREATE TABLE "ReportUpdate" (
 "id" TEXT PRIMARY KEY,
 "reportId" TEXT NOT NULL REFERENCES "Report"("id") ON DELETE CASCADE,
 "actorId" TEXT NOT NULL REFERENCES "User"("id"),
 "status" "ReportStatus" NOT NULL,
 "note" TEXT NOT NULL DEFAULT '',
 "assignedToId" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ReportUpdate_reportId_createdAt_idx" ON "ReportUpdate"("reportId", "createdAt");
