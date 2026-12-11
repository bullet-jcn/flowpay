BEGIN;

CREATE TABLE "settlement" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "exchangeRate" DECIMAL(12,6) NOT NULL,
    "feeRate" DECIMAL(8,6) NOT NULL,
    "grossAmount" DECIMAL(18,2) NOT NULL,
    "feeAmount" DECIMAL(18,2) NOT NULL,
    "netAmount" DECIMAL(18,2) NOT NULL,
    "settledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settlement_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "settlement_amounts_check" CHECK (
        "currency" = 'USD' AND "exchangeRate" > 0 AND "feeRate" BETWEEN 0 AND 1
        AND "grossAmount" >= 0 AND "feeAmount" >= 0 AND "netAmount" >= 0
        AND "feeAmount" + "netAmount" = "grossAmount"
    )
);

CREATE UNIQUE INDEX "settlement_paymentId_key" ON "settlement"("paymentId");

ALTER TABLE "settlement" ADD CONSTRAINT "settlement_paymentId_fkey"
FOREIGN KEY ("paymentId") REFERENCES "payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Apply the same demo quote to Sepolia receipts confirmed before settlement was introduced.
WITH gross AS (
    SELECT "id" AS "paymentId", ROUND("amount", 2) AS "grossAmount"
    FROM "payment"
    WHERE "provider" = 'SEPOLIA_USDC' AND "status" = 'CONFIRMED'
), quotes AS (
    SELECT "paymentId", "grossAmount", ROUND("grossAmount" * 0.005, 2) AS "feeAmount"
    FROM gross
)
INSERT INTO "settlement" ("id", "paymentId", "currency", "exchangeRate", "feeRate", "grossAmount", "feeAmount", "netAmount")
SELECT gen_random_uuid()::text, "paymentId", 'USD', 1, 0.005, "grossAmount", "feeAmount", "grossAmount" - "feeAmount"
FROM quotes;

COMMIT;
