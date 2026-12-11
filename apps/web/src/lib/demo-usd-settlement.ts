export type DemoUsdQuote = {
  currency: string;
  exchangeRate: string;
  feePercent: string;
  grossAmount: string;
  feeAmount: string;
  netAmount: string;
};

export type DemoUsdSettlement = DemoUsdQuote & { settledAt: string };
