BEGIN;

ALTER TABLE "payment_request" ADD COLUMN "idempotencyKey" VARCHAR(128);

CREATE UNIQUE INDEX "payment_request_companyId_idempotencyKey_key"
ON "payment_request" ("companyId", "idempotencyKey");

COMMIT;
