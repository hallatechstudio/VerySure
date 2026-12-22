ALTER TABLE "Product"
 ADD COLUMN "registrationStatus" "ManufacturerStatus" NOT NULL DEFAULT 'pending',
 ADD COLUMN "registrationReviewedBy" TEXT,
 ADD COLUMN "registrationReviewedAt" TIMESTAMP(3),
 ADD COLUMN "registrationReason" TEXT;
-- Preserve products covered by an earlier approved batch. Pending/rejected-only
-- products do not acquire verified status just because they were entered.
UPDATE "Product" p SET "registrationStatus" = 'approved',
 "registrationReviewedBy" = b."reviewedBy",
 "registrationReviewedAt" = COALESCE(b."reviewedAt", b."createdAt"),
 "registrationReason" = 'Carried forward from a previously approved product batch.'
FROM (SELECT DISTINCT ON ("productId") * FROM "Batch"
 WHERE "approvalStatus" = 'approved' ORDER BY "productId", "createdAt" DESC) b
WHERE p.id = b."productId" AND btrim(p.regulatory) <> '';
-- Remove redundant waiting queues only for already-verified eligible products.
-- Never revive a rejected batch, undo a recall, unblock a code or erase fees.
UPDATE "Batch" b SET "approvalStatus" = 'approved',
 "reviewReason" = 'Eligible through verified product registration; no batch review required.'
FROM "Product" p JOIN "Manufacturer" m ON m.id=p."manufacturerId"
 JOIN "User" u ON u.id=m.id JOIN "CertifyingBody" c ON c.code=m.agency
WHERE b."productId"=p.id AND b."approvalStatus"='pending'
 AND p."registrationStatus"='approved' AND m.status='approved'
 AND u.status='active' AND c.active=true;
