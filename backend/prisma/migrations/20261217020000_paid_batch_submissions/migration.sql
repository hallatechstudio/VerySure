ALTER TABLE "Batch" ADD COLUMN "submissionStatus" TEXT NOT NULL DEFAULT 'submitted',
ADD COLUMN "submittedAt" TIMESTAMP(3);
