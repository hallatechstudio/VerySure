ALTER TABLE "Advert" ADD COLUMN "photoId" TEXT;
ALTER TABLE "Advert" ADD CONSTRAINT "Advert_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "Photo"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE TABLE "NotificationBroadcast" (
  "id" TEXT NOT NULL,
  "createdBy" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "allUsers" BOOLEAN NOT NULL DEFAULT false,
  "roles" "Role"[],
  "recipientCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NotificationBroadcast_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "NotificationBroadcast_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "NotificationBroadcast_createdBy_idempotencyKey_key" ON "NotificationBroadcast"("createdBy", "idempotencyKey");
CREATE INDEX "NotificationBroadcast_createdAt_idx" ON "NotificationBroadcast"("createdAt");
ALTER TABLE "Notification" ADD COLUMN "broadcastId" TEXT;
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_broadcastId_fkey" FOREIGN KEY ("broadcastId") REFERENCES "NotificationBroadcast"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Notification_broadcastId_read_idx" ON "Notification"("broadcastId", "read");
