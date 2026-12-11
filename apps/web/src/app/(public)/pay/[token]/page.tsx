import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import type { PaymentProgress } from "@/lib/payment-progress";
import { BankTransferStatus } from "./bank-transfer-status";
import { SepoliaCheckout, type SepoliaCheckoutData } from "./sepolia-checkout";

export const metadata: Metadata = {
  title: "付款信息",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

type BankPaymentRequest = {
  requestedAmount: string;
  paymentCurrency: "USD";
  expiresAt: string | null;
  transferReference: string;
  paymentProgress: PaymentProgress;
};

const expiryDate = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export default async function PaymentPage({ params }: PageProps<"/pay/[token]">) {
  const { token } = await params;
  const apiOrigin = process.env.FLOWPAY_API_ORIGIN ?? "http://127.0.0.1:3001";
  const endpoint = new URL(`/api/v1/public/pay/${encodeURIComponent(token)}`, apiOrigin);
  const response = await fetch(endpoint, {
    cache: "no-store",
    signal: AbortSignal.timeout(5_000),
  }).catch(() => null);

  if (response?.status === 404) notFound();
  if (!response?.ok) {
    return <PageHeader title="暂时无法加载付款信息" description="请稍后刷新链接重试。" />;
  }

  const { paymentRequest }: { paymentRequest: BankPaymentRequest | SepoliaCheckoutData } = await response.json();
  if (paymentRequest.paymentCurrency === "USDC") {
    return <SepoliaCheckout key={token} token={token} paymentRequest={paymentRequest} />;
  }
  return (
    <>
      <PageHeader title="付款信息" description="请核对商户提供的演示付款金额。" />
      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-(--radius-panel) border border-line bg-surface p-(--space-panel)">
          <h2 className="text-sm font-medium text-muted">应付金额</h2>
          <p className="mt-2 text-2xl font-semibold tabular-nums">{paymentRequest.requestedAmount} {paymentRequest.paymentCurrency}</p>
          {paymentRequest.expiresAt && (
            <p className="mt-3 text-sm text-muted">
              链接到期 <time dateTime={paymentRequest.expiresAt}>{expiryDate.format(new Date(paymentRequest.expiresAt))} UTC</time>
            </p>
          )}
        </section>
        <section className="rounded-(--radius-panel) border border-line bg-surface p-(--space-panel)">
          <h2 className="text-lg font-semibold">模拟银行付款</h2>
          <p className="mt-2 text-muted">记下转账参考号。完成演示转账后，点「我已付款」通知商户核对。</p>
          <dl className="mt-4 rounded-lg bg-background p-3">
            <dt className="text-sm text-muted">转账参考号</dt>
            <dd className="mt-1 break-all font-medium tracking-wide">{paymentRequest.transferReference}</dd>
          </dl>
          <BankTransferStatus key={token} token={token} currency={paymentRequest.paymentCurrency} initialProgress={paymentRequest.paymentProgress} />
        </section>
      </div>
    </>
  );
}
