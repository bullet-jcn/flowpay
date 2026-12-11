ALTER TABLE "payment_request" ADD COLUMN "sepoliaRequiresReference" BOOLEAN NOT NULL DEFAULT false;
DROP INDEX "payment_request_sepoliaRecipient_key";
