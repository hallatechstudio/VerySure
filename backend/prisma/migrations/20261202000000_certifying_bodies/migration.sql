CREATE TABLE "CertifyingBody" (
  "code" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "CertifyingBody" ("code", "name") VALUES
('NAFDAC', 'National Agency for Food and Drug Administration and Control'),
('SON', 'Standards Organisation of Nigeria');
ALTER TABLE "Report" ADD COLUMN "agency" TEXT NOT NULL DEFAULT 'NAFDAC';
UPDATE "Report" r SET "agency" = b."agency" FROM "ProductCode" c JOIN "Batch" b ON b.id=c."batchId" WHERE r.code=c.value;
CREATE INDEX "Report_agency_status_createdAt_idx" ON "Report" ("agency", "status", "createdAt");
