ALTER TABLE "Batch" DROP CONSTRAINT "batch_quantity";
ALTER TABLE "Batch" ADD CONSTRAINT "batch_quantity" CHECK (quantity >= 1 AND quantity <= 100000);
