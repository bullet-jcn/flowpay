"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { paymentProgressLabels, type PaymentProgress } from "@/lib/payment-progress";

export function BankTransferStatus({ token, initialProgress, currency }: {
  token: string;
  initialProgress: PaymentProgress;
  currency: string;
}) {
  const [progress, setProgress] = useState(initialProgress);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const router = useRouter();

  useEffect(() => () => request.current?.abort(), []);

  async function checkStatus(report: boolean) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");

    try {
      const path = `/api/v1/public/pay/${encodeURIComponent(token)}`;
      const response = await fetch(report ? `${path}/report-transfer` : path, {
        method: report ? "POST" : "GET",
        cache: "no-store",
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;

      if (response.status === 404) {
        router.refresh();
        return;
      }
      if (!response.ok) throw new Error("Could not read payment progress");

      const { paymentRequest }: { paymentRequest: { paymentProgress: PaymentProgress } } = await response.json();
      if (!controller.signal.aborted) setProgress(paymentRequest.paymentProgress);
    } catch {
      if (!controller.signal.aborted) setError("暂时无法更新状态，请稍后重试。");
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  const canReport = !progress.hasPendingTransfer && progress.remainingAmount !== "0";
  return (
    <div className="mt-5 border-t border-line pt-4">
      <p className="font-semibold" role="status">
        {progress.hasPendingTransfer ? "等待确认" : paymentProgressLabels[progress.status]}
      </p>
      <p className="mt-2 text-sm text-muted">已确认 {progress.confirmedAmount} {currency} · 剩余 {progress.remainingAmount} {currency}</p>
      {progress.hasPendingTransfer && <p className="mt-2 text-sm text-muted">已通知商户，等候核对。</p>}
      {error && <p className="mt-2 text-sm text-red-800" role="alert">{error}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {canReport && (
          <button type="button" disabled={busy} className="action-link cursor-pointer disabled:opacity-60" onClick={() => void checkStatus(true)}>我已付款</button>
        )}
        <button type="button" disabled={busy} className="min-h-11 cursor-pointer rounded-lg border border-line px-4 hover:bg-brand-soft disabled:opacity-60" onClick={() => void checkStatus(false)}>
          {busy ? "正在更新…" : "刷新状态"}
        </button>
      </div>
    </div>
  );
}
