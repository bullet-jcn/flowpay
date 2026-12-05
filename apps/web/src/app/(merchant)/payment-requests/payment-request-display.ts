export const paymentRequestStatusLabels = { OPEN: "开放", CLOSED: "已关闭" };

export const paymentRequestDateTime = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "short",
});

export function normalizePaymentRequestAmount(input: string) {
  const amount = input.trim();
  if (!/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(amount) || !/[1-9]/.test(amount)) {
    return null;
  }

  const [whole, cents = ""] = amount.split(".");
  return `${whole}.${cents.padEnd(2, "0")}`;
}

export function formatRequestedAmount(amount: string) {
  const [whole, fraction = ""] = amount.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${grouped}.${fraction.padEnd(2, "0")}`;
}
