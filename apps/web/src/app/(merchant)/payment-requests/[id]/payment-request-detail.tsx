"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useMerchantSession } from "@/components/auth/merchant-session";
import type { DemoUsdSettlement } from "@/lib/demo-usd-settlement";
import { paymentProgressLabels } from "@/lib/payment-progress";
import { formatRequestedAmount, paymentRequestDateTime, paymentRequestStatusLabels } from "../payment-request-display";
import { BankTransferReview, type BankTransferDetails } from "./bank-transfer-review";

type PaymentRequest = BankTransferDetails & {
  requestedAmount: string;
  settlementCurrency: string;
  status: keyof typeof paymentRequestStatusLabels;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  publicPaymentPath: string | null;
  sepoliaRecipient: string | null;
  demoUsdSettlement: DemoUsdSettlement | null;
};

type DetailState =
  | { status: "loading" }
  | { status: "not-found" }
  | { status: "error" }
  | { status: "ready"; paymentRequest: PaymentRequest };

export function PaymentRequestDetail({ id }: { id: string }) {
  const { activeCompany } = useMerchantSession();

  if (!activeCompany) {
    return <p className="text-muted" role="status">当前账号暂无可访问的企业。</p>;
  }

  // 企业或请求 ID 变化时重新加载，避免短暂展示上一个请求的数据。
  return (
    <DetailContent
      key={JSON.stringify([activeCompany.id, id])}
      companyId={activeCompany.id}
      id={id}
    />
  );
}

function DetailContent({ companyId, id }: { companyId: string; id: string }) {
  const router = useRouter();
  const [state, setState] = useState<DetailState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadDetail() {
      try {
        const response = await fetch(
          `/api/v1/companies/${encodeURIComponent(companyId)}/payment-requests/${encodeURIComponent(id)}`,
          { cache: "no-store", signal: controller.signal },
        );
        if (controller.signal.aborted) return;

        if (response.status === 401) {
          router.replace("/login");
          return;
        }

        if (response.status === 404) {
          setState({ status: "not-found" });
          return;
        }

        if (!response.ok) throw new Error("Could not load the payment request");

        const { paymentRequest }: { paymentRequest: PaymentRequest } = await response.json();
        if (!controller.signal.aborted) setState({ status: "ready", paymentRequest });
      } catch {
        if (!controller.signal.aborted) setState({ status: "error" });
      }
    }

    void loadDetail();
    return () => controller.abort();
  }, [attempt, companyId, id, router]);

  if (state.status === "loading") {
    return <p className="text-muted" role="status">正在加载收款请求…</p>;
  }

  if (state.status === "not-found") {
    return <p className="text-muted" role="status">在当前企业中找不到这笔收款请求。</p>;
  }

  if (state.status === "error") {
    return (
      <div>
        <p role="alert">暂时无法加载收款请求。</p>
        <button
          className="action-link mt-4 cursor-pointer"
          type="button"
          onClick={() => {
            setState({ status: "loading" });
            setAttempt((previous) => previous + 1);
          }}
        >
          重试
        </button>
      </div>
    );
  }

  const request = state.paymentRequest;
  return (
    <>
    <section className="rounded-(--radius-panel) border border-line bg-surface p-(--space-panel)">
      <h2 className="text-xl font-semibold">请求信息</h2>
      <dl className="mt-4 grid gap-x-8 gap-y-5 sm:grid-cols-2 [&_dt]:text-sm [&_dt]:text-muted [&_dd]:mt-1">
        <div>
          <dt>请求编号</dt>
          <dd className="break-all">{request.id}</dd>
        </div>
        <div>
          <dt>请求状态</dt>
          <dd>{paymentRequestStatusLabels[request.status]}</dd>
        </div>
        <div>
          <dt>请求金额</dt>
          <dd className="tabular-nums">{request.requestedAmount} {request.paymentCurrency}</dd>
        </div>
        <div>
          <dt>结算币种</dt>
          <dd>{request.settlementCurrency}</dd>
        </div>
        <div>
          <dt>创建时间</dt>
          <dd><time dateTime={request.createdAt}>{paymentRequestDateTime.format(new Date(request.createdAt))}</time></dd>
        </div>
        <div>
          <dt>最后更新</dt>
          <dd><time dateTime={request.updatedAt}>{paymentRequestDateTime.format(new Date(request.updatedAt))}</time></dd>
        </div>
        {request.expiresAt && (
          <div>
            <dt>到期时间</dt>
            <dd><time dateTime={request.expiresAt}>{paymentRequestDateTime.format(new Date(request.expiresAt))}</time></dd>
          </div>
        )}
      </dl>
      {request.publicPaymentPath && <PaymentLink path={request.publicPaymentPath} />}
    </section>
    {request.sepoliaRecipient ? (
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-(--radius-panel) border border-line bg-surface p-(--space-panel)">
          <h2 className="text-xl font-semibold">测试网 USDC 到账</h2>
          <p className="mt-3">{paymentProgressLabels[request.paymentProgress.status]} · 已确认 {request.paymentProgress.confirmedAmount} USDC</p>
          <button type="button" className="mt-4 inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-line px-4"
            onClick={() => setAttempt((previous) => previous + 1)}>刷新到账状态</button>
        </section>
        <DemoUsdSettlementPanel settlement={request.demoUsdSettlement} />
      </div>
    ) : (
      <BankTransferReview companyId={companyId} request={request} onRefresh={() => {
        setState({ status: "loading" });
        setAttempt((previous) => previous + 1);
      }} />
    )}
    </>
  );
}

function DemoUsdSettlementPanel({ settlement }: { settlement: DemoUsdSettlement | null }) {
  return (
    <section className="rounded-(--radius-panel) border border-line bg-surface p-(--space-panel)">
      <h2 className="text-xl font-semibold">模拟 USD 结算</h2>
      {settlement ? (
        <>
          <p className="mt-3 text-sm font-medium text-brand">模拟结算已完成</p>
          <dl className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] gap-3 text-sm [&_dt]:text-muted [&_dd]:text-right [&_dd]:tabular-nums">
            <dt>结算总额</dt><dd>{formatRequestedAmount(settlement.grossAmount)} USD</dd>
            <dt>商户手续费（{settlement.feePercent}%）</dt><dd>{formatRequestedAmount(settlement.feeAmount)} USD</dd>
            <dt>净结算</dt><dd className="font-semibold">{formatRequestedAmount(settlement.netAmount)} USD</dd>
            <dt>完成时间</dt><dd><time dateTime={settlement.settledAt}>{paymentRequestDateTime.format(new Date(settlement.settledAt))}</time></dd>
          </dl>
        </>
      ) : <p className="mt-3 text-sm text-muted">链上付款确认后生成模拟结算。</p>}
    </section>
  );
}

function PaymentLink({ path }: { path: string }) {
  const [copyMessage, setCopyMessage] = useState("");

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(new URL(path, window.location.origin).href);
      setCopyMessage("付款链接已复制。");
    } catch {
      setCopyMessage("复制失败，请打开付款页后从地址栏复制。");
    }
  }

  return (
    <div className="mt-6 border-t border-line pt-5">
      <h3 className="font-semibold">客户付款链接</h3>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" className="action-link cursor-pointer" onClick={copyLink}>复制付款链接</button>
        <Link className="text-brand underline underline-offset-4" href={path} prefetch={false} target="_blank" rel="noreferrer">
          打开付款页
        </Link>
      </div>
      {copyMessage && <p className="mt-2 text-sm text-muted" role="status">{copyMessage}</p>}
    </div>
  );
}
