CREATE TABLE "BatchDraft" (
 "id" UUID NOT NULL PRIMARY KEY,
 "userId" TEXT NOT NULL,
 "data" JSONB NOT NULL,
 "batchId" TEXT,
 "deletedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "BatchDraft_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "BatchDraft_userId_updatedAt_idx" ON "BatchDraft"("userId", "updatedAt");
