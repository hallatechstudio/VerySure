ALTER TABLE "Verification" ADD COLUMN "productName" TEXT;
UPDATE "Verification" v SET "productName" = p.name FROM "Product" p WHERE v."productId" = p.id;
