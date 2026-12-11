BEGIN;

ALTER TABLE "payment_request" ADD COLUMN "sepoliaRecipient" VARCHAR(42);
ALTER TABLE "payment" ADD COLUMN "sepoliaTxHash" VARCHAR(66);

CREATE UNIQUE INDEX "payment_request_sepoliaRecipient_key" ON "payment_request"("sepoliaRecipient");
CREATE UNIQUE INDEX "payment_sepoliaTxHash_key" ON "payment"("sepoliaTxHash");

ALTER TABLE "payment" DROP CONSTRAINT "payment_confirmation_fields_check";
ALTER TABLE "payment" ADD CONSTRAINT "payment_confirmation_fields_check" CHECK (
    (
        "status" = 'PENDING' AND "amount" IS NULL AND "confirmedAt" IS NULL
        AND "confirmedById" IS NULL AND "sepoliaTxHash" IS NULL AND "provider" <> 'SEPOLIA_USDC'
    )
    OR (
        "status" = 'CONFIRMED' AND "amount" IS NOT NULL AND "amount" > 0 AND "confirmedAt" IS NOT NULL
        AND (
            ("provider" = 'SEPOLIA_USDC' AND "currency" = 'USDC'
                AND "confirmedById" IS NULL AND "sepoliaTxHash" IS NOT NULL)
            OR ("provider" <> 'SEPOLIA_USDC' AND "confirmedById" IS NOT NULL AND "sepoliaTxHash" IS NULL)
        )
    )
);

COMMIT;
