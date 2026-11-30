-- Legacy official numbers do not override a company's assigned agency.
-- A changed assignment requires a fresh review rather than carrying an old decision over.
UPDATE "Batch" AS b
SET "agency" = m."agency",
    "approvalStatus" = 'pending',
    "reviewReason" = NULL,
    "reviewedBy" = NULL,
    "reviewedAt" = NULL
FROM "Product" AS p
JOIN "Manufacturer" AS m ON m."id" = p."manufacturerId"
WHERE b."productId" = p."id" AND b."agency" <> m."agency";
