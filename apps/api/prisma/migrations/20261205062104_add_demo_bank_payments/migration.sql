BEGIN;

CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'CONFIRMED');

ALTER TABLE "payment_request"
ADD COLUMN "bankTransferReference" UUID NOT NULL DEFAULT gen_random_uuid();

CREATE TABLE "payment" (
    "id" TEXT NOT NULL,
    "paymentRequestId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "amount" DECIMAL(18,6),
    "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" TIMESTAMP(3),
    "confirmedById" TEXT,

    CONSTRAINT "payment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payment_confirmation_fields_check" CHECK (
      ("status" = 'PENDING' AND "amount" IS NULL AND "confirmedAt" IS NULL AND "confirmedById" IS NULL)
      OR ("status" = 'CONFIRMED' AND "amount" IS NOT NULL AND "amount" > 0 AND "confirmedAt" IS NOT NULL AND "confirmedById" IS NOT NULL)
    )
);

CREATE INDEX "payment_paymentRequestId_reportedAt_idx" ON "payment" ("paymentRequestId", "reportedAt");
CREATE UNIQUE INDEX "payment_request_bankTransferReference_key" ON "payment_request" ("bankTransferReference");

ALTER TABLE "payment" ADD CONSTRAINT "payment_paymentRequestId_fkey"
FOREIGN KEY ("paymentRequestId") REFERENCES "payment_request" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payment" ADD CONSTRAINT "payment_confirmedById_fkey"
FOREIGN KEY ("confirmedById") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
