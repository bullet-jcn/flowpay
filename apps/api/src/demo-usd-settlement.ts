import { Prisma } from "./generated/prisma/client.ts";

const exchangeRate = new Prisma.Decimal(1);
const feeRate = new Prisma.Decimal("0.005");

export function quoteDemoUsdSettlement(amount: Prisma.Decimal) {
  // Round the USD gross first so the displayed gross, fee and net add up to the cent.
  const grossAmount = amount.mul(exchangeRate).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const feeAmount = grossAmount.mul(feeRate).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  return {
    currency: "USD", exchangeRate, feeRate,
    grossAmount, feeAmount, netAmount: grossAmount.minus(feeAmount),
  };
}

export const demoUsdSettlementSelect = {
  currency: true, exchangeRate: true, feeRate: true, grossAmount: true, feeAmount: true, netAmount: true, settledAt: true,
} satisfies Prisma.SettlementSelect;

type DemoUsdQuote = Omit<Prisma.SettlementGetPayload<{ select: typeof demoUsdSettlementSelect }>, "settledAt">;

export function serializeDemoUsdQuote(quote: DemoUsdQuote) {
  return {
    currency: quote.currency,
    exchangeRate: quote.exchangeRate.toFixed(),
    feePercent: quote.feeRate.mul(100).toFixed(),
    grossAmount: quote.grossAmount.toFixed(2),
    feeAmount: quote.feeAmount.toFixed(2),
    netAmount: quote.netAmount.toFixed(2),
  };
}
