export const paymentProgressLabels = {
  UNPAID: "等待付款",
  PARTIAL: "部分到账",
  FULLY_PAID: "已足额到账",
  OVERPAID: "超额到账",
};

export type PaymentProgress = {
  status: keyof typeof paymentProgressLabels;
  confirmedAmount: string;
  remainingAmount: string;
  hasPendingTransfer: boolean;
};
