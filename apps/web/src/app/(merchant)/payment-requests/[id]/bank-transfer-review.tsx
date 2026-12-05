"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { paymentProgressLabels, type PaymentProgress } from "@/lib/payment-progress";
import { normalizePaymentRequestAmount, paymentRequestDateTime } from "../payment-request-display";

export type BankTransferDetails = {
  id: string;
  paymentCurrency: string;
  transferReference: string;
  paymentProgress: PaymentProgress;
  payments: {
    id: string;
    status: "PENDING" | "CONFIRMED";
    amount: string | null;
    currency: string;
    reportedAt: string;
    confirmedAt: string | null;
  }[];
};

export function BankTransferReview({ companyId, request, onRefresh }: {
  companyId: string;
  request: BankTransferDetails;
  onRefresh: () => void;
}) {
  const pending = request.payments.find((payment) => payment.status === "PENDING");
  const { status, confirmedAmount, remainingAmount } = request.paymentProgress;
  return (
    <section className="mt-6 rounded-(--radius-panel) border border-line bg-surface p-(--space-panel)">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">模拟到账</h2>
        <button type="button" className="min-h-11 cursor-pointer rounded-lg border border-line px-4 hover:bg-brand-soft" onClick={onRefresh}>刷新详情</button>
      </div>
      <dl className="mt-4 grid gap-4 [&_dt]:text-sm [&_dt]:text-muted [&_dd]:mt-1 sm:grid-cols-3">
        <div><dt>收款进度</dt><dd>{paymentProgressLabels[status]}</dd></div>
        <div><dt>累计确认到账</dt><dd>{confirmedAmount} {request.paymentCurrency}</dd></div>
        <div><dt>剩余应付</dt><dd>{remainingAmount} {request.paymentCurrency}</dd></div>
      </dl>
      <p className="mt-4 break-all text-sm text-muted">转账参考号 <span className="font-medium text-foreground">{request.transferReference}</span></p>
      {pending && <ReviewForm key={pending.id} companyId={companyId} requestId={request.id} paymentId={pending.id} onRefresh={onRefresh} />}
      {request.payments.length > 0 && (
        <ul className="mt-4 divide-y divide-line border-t border-line" aria-label="付款记录">
          {request.payments.map((payment) => {
            const date = payment.confirmedAt ?? payment.reportedAt;
            return (
              <li className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3 text-sm" key={payment.id}>
                <span>{payment.amount === null ? "客户已申报 · 待核对" : `确认到账 ${payment.amount} ${payment.currency}`}</span>
                <time className="text-muted" dateTime={date}>{paymentRequestDateTime.format(new Date(date))}</time>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function ReviewForm({ companyId, requestId, paymentId, onRefresh }: {
  companyId: string;
  requestId: string;
  paymentId: string;
  onRefresh: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const request = useRef<AbortController | null>(null);
  const router = useRouter();

  useEffect(() => () => request.current?.abort(), []);

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current) return;

    const receivedAmount = normalizePaymentRequestAmount(amount);
    if (receivedAmount === null) {
      setError("请输入大于 0 的到账金额，最多两位小数。");
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(
        `/api/v1/companies/${encodeURIComponent(companyId)}/payment-requests/${encodeURIComponent(requestId)}/payments/${encodeURIComponent(paymentId)}/confirm`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ amount: receivedAmount }),
          signal: controller.signal,
        },
      );
      if (controller.signal.aborted) return;
      if (response.status === 401) {
        router.replace("/login");
      } else if (response.ok || response.status === 409) {
        onRefresh();
      } else {
        setError("暂时无法确认到账，请刷新详情后重试。");
      }
    } catch {
      if (!controller.signal.aborted) setError("暂时无法确认到账，请刷新详情后重试。");
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setSubmitting(false);
      }
    }
  }

  return (
    <form method="post" onSubmit={confirm} className="mt-5 rounded-lg border border-line bg-background p-4">
      <p className="font-semibold">待核对</p>
      <p className="mt-1 text-sm text-muted">核对上方参考号，填入这次演示中收到的金额。</p>
      <label className="mt-3 block text-sm font-medium" htmlFor="received-amount">实际到账金额（USD）</label>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <input
          id="received-amount" name="receivedAmount" inputMode="decimal" type="text" required value={amount}
          onChange={(event) => { setAmount(event.target.value); setError(""); }}
          className="min-h-11 w-48 max-w-full rounded-lg border border-line bg-surface px-3 outline-brand focus-visible:outline-2"
        />
        <button type="submit" disabled={submitting} className="action-link cursor-pointer disabled:opacity-60">{submitting ? "正在确认…" : "确认模拟到账"}</button>
      </div>
      {error && <p className="mt-2 text-sm text-red-800" role="alert">{error}</p>}
    </form>
  );
}
