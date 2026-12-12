ALTER TABLE "User" ADD COLUMN "isSuperAdmin" BOOLEAN NOT NULL DEFAULT false;
-- Preserve the initial owner's access; additional administrators remain ordinary Admins.
UPDATE "User" SET "isSuperAdmin"=true WHERE id=(SELECT id FROM "User" WHERE role='admin' AND status='active' ORDER BY "createdAt", id LIMIT 1);
ALTER TABLE "User" ADD CONSTRAINT "User_super_admin_role" CHECK (NOT "isSuperAdmin" OR role='admin');
CREATE TABLE "AccountInvitation" (
 "id" TEXT PRIMARY KEY,
 "email" TEXT NOT NULL UNIQUE,
 "name" TEXT NOT NULL,
 "role" "Role" NOT NULL,
 "organization" TEXT,
 "invitedBy" TEXT NOT NULL REFERENCES "User"("id"),
 "tokenHash" TEXT UNIQUE,
 "expiresAt" TIMESTAMP(3) NOT NULL,
 "acceptedAt" TIMESTAMP(3),
 "revokedAt" TIMESTAMP(3),
 "deliveryStatus" TEXT NOT NULL DEFAULT 'sending',
 "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "sentAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "AccountInvitation_role_check" CHECK ((role='admin' AND organization IS NULL) OR (role='monitor' AND organization IS NOT NULL))
);
CREATE INDEX "AccountInvitation_createdAt_id_idx" ON "AccountInvitation" ("createdAt", "id");
