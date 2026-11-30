-- Retain historical records but revoke access for the removed certifying body.
DELETE FROM "Session" WHERE "userId" IN (
  SELECT "id" FROM "User" WHERE "role" = 'monitor' AND "organization" = 'SON'
);
UPDATE "User" SET "status" = 'suspended'
WHERE "role" = 'monitor' AND "organization" = 'SON';

-- Previous decisions from the removed agency must not become NAFDAC approvals.
UPDATE "Batch" SET "agency" = 'NAFDAC', "approvalStatus" = 'pending',
  "reviewReason" = 'Awaiting NAFDAC review after agency removal.',
  "reviewedBy" = NULL, "reviewedAt" = NULL
WHERE "agency" <> 'NAFDAC';
UPDATE "Manufacturer" SET "agency" = 'NAFDAC', "status" = 'pending',
  "approval" = NULL, "approvedBy" = NULL, "approvedAt" = NULL,
  "reason" = 'Awaiting NAFDAC review after agency removal.'
WHERE "agency" <> 'NAFDAC';
