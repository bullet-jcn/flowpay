BEGIN;

ALTER TABLE "payment_request" ADD COLUMN "publicToken" UUID NOT NULL DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX "payment_request_publicToken_key" ON "payment_request" ("publicToken");

COMMIT;
