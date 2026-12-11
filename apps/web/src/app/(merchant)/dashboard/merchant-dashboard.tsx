"use client";

import Link from "next/link";
import { useMerchantSession } from "@/components/auth/merchant-session";
import { formatRequestedAmount } from "../payment-requests/payment-request-display";
import {
  ActivityFeedback, activityButtonClass, activityDateTime, ConfirmedReceiptTable,
  useMerchantActivity, type ConfirmedReceipt,
} from "../merchant-activity";

type DashboardData = {
  confirmedAmount: string;
  confirmedPaymentCount: number;
  confirmedUsdcAmount: string;
  confirmedUsdcCount: number;
  demoUsdNetAmount: string;
  demoUsdSettlementCount: number;
  pendingRequestCount: number;
  recentPayments: ConfirmedReceipt[];
  pendingTransfers: { id: string; reportedAt: string; paymentRequestId: string; requestedAmount: string }[];
};

const summaryCardClass = "min-w-0 rounded-2xl border p-5 lg:min-h-[222px] lg:p-6";
const attentionCardClass = "min-w-0 rounded-(--radius-panel) border border-line bg-surface p-5";

export function MerchantDashboard() {
  const { activeCompany } = useMerchantSession();
  if (!activeCompany) return <p className="text-muted" role="status">当前账号暂无可访问的企业。</p>;
  return <DashboardContent key={activeCompany.id} companyId={activeCompany.id} />;
}

function DashboardContent({ companyId }: { companyId: string }) {
  const { state, reload } = useMerchantActivity<DashboardData>(`/api/v1/companies/${encodeURIComponent(companyId)}/dashboard`);
  if (state.status !== "ready") return <ActivityFeedback status={state.status} reload={reload} />;

  const {
    confirmedAmount, confirmedPaymentCount, confirmedUsdcAmount, confirmedUsdcCount,
    demoUsdNetAmount, demoUsdSettlementCount, pendingRequestCount, recentPayments, pendingTransfers,
  } = state.data;
  return (
    <div className="grid min-w-0 gap-6 lg:gap-8">
      <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
        <section className={`${summaryCardClass} border-[#123a2e] bg-[#123a2e] text-white`}>
          <h2 className="text-base font-semibold">Sepolia 测试网 USDC</h2>
          <p className="mt-6 flex flex-wrap items-baseline gap-x-3 lg:mt-7">
            <span className="min-w-0 wrap-anywhere text-[clamp(2rem,3vw,2.5rem)] leading-tight font-semibold tabular-nums">{formatRequestedAmount(confirmedUsdcAmount)}</span>
            <span className="text-sm">USDC</span>
          </p>
          <p className="mt-3 text-sm text-white/80">累计链上确认到账 · {confirmedUsdcCount.toLocaleString("zh-CN")} 笔</p>
        </section>
        <section className={`${summaryCardClass} border-line bg-surface`}>
          <h2 className="text-base font-semibold">模拟银行 USD</h2>
          <p className="mt-6 flex flex-wrap items-baseline gap-x-3 lg:mt-7">
            <span className="min-w-0 wrap-anywhere text-[clamp(2rem,3vw,2.5rem)] leading-tight font-semibold tabular-nums">{formatRequestedAmount(confirmedAmount)}</span>{" "}
            <span className="text-sm text-muted">USD</span>
          </p>
          <p className="mt-3 text-sm text-muted">累计确认模拟到账 · {confirmedPaymentCount.toLocaleString("zh-CN")} 笔</p>
        </section>
      </div>

      <section aria-labelledby="attention-title">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold" id="attention-title">需要关注</h2>
          <Link href="/payment-requests" className={activityButtonClass}>查看全部请求</Link>
        </div>
        <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-6">
          <section className={attentionCardClass}>
            <h3 className="text-base font-semibold">待核对转账 <span className="ml-1 text-sm font-normal text-muted">{pendingRequestCount} 笔请求</span></h3>
            {pendingTransfers.length === 0 ? <p className="mt-3 text-sm text-muted">暂无待核对的转账。</p> : (
              <ul className="mt-2 divide-y divide-line">
                {pendingTransfers.map((item) => (
                  <li className="flex items-center justify-between gap-3 py-3 last:pb-0" key={item.id}>
                    <div className="min-w-0 text-sm">
                      <p className="wrap-anywhere font-medium">{item.paymentRequestId}</p>
                      <p className="text-xs text-muted">应收 {formatRequestedAmount(item.requestedAmount)} USD · <time dateTime={item.reportedAt}>{activityDateTime.format(new Date(item.reportedAt))} 申报</time></p>
                    </div>
                    <Link href={`/payment-requests/${encodeURIComponent(item.paymentRequestId)}`} className={`${activityButtonClass} shrink-0 sm:min-w-24`} aria-label={`处理收款请求 ${item.paymentRequestId}`}>处理</Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className={`${attentionCardClass} self-stretch`}>
            <h3 className="text-base font-semibold">USDC 模拟净结算</h3>
            <p className="mt-3 wrap-anywhere text-xl font-semibold tabular-nums">{formatRequestedAmount(demoUsdNetAmount)} USD</p>
            <p className="mt-2 text-sm text-muted">已记录 {demoUsdSettlementCount.toLocaleString("zh-CN")} 笔模拟结算。</p>
          </section>
        </div>
      </section>

      <section aria-labelledby="recent-receipts-title">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold" id="recent-receipts-title">最近收款</h2>
          <Link href="/transactions" className="font-medium text-brand underline-offset-4 hover:underline">查看全部流水</Link>
        </div>
        <ConfirmedReceiptTable rows={recentPayments} emptyMessage="当前企业暂无已确认的到账记录。" />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">按渠道分别汇总到账，模拟净结算单独展示。</p>
          <button className={activityButtonClass} type="button" onClick={reload}>刷新总览</button>
        </div>
      </section>
    </div>
  );
}
