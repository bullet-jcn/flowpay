"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatRequestedAmount } from "./payment-requests/payment-request-display";

export type ConfirmedReceipt = {
  id: string;
  paymentRequestId: string;
  amount: string;
  currency: string;
  confirmedAt: string;
  provider: "DEMO_BANK" | "SEPOLIA_USDC";
  settlement: { currency: string; netAmount: string } | null;
};

type ActivityData<T> =
  | { status: "loading" | "forbidden" | "invalid-query" | "error" }
  | { status: "ready"; data: T };

export const activityDateTime = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Etc/GMT-8",
});

export const activityButtonClass = "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-line bg-surface px-4 font-medium hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:bg-line/60 disabled:text-muted";

export function useMerchantActivity<T>(endpoint: string) {
  const router = useRouter();
  const [state, setState] = useState<ActivityData<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch(endpoint, {
          cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
        });
        if (controller.signal.aborted) return;

        if (response.status === 401) {
          router.replace("/login");
          return;
        }
        if (response.status === 403 || response.status === 400) {
          setState({ status: response.status === 403 ? "forbidden" : "invalid-query" });
          return;
        }
        if (!response.ok) throw new Error("Could not load merchant activity");

        const data: T = await response.json();
        if (!controller.signal.aborted) setState({ status: "ready", data });
      } catch {
        if (!controller.signal.aborted) setState({ status: "error" });
      }
    }

    void load();
    return () => controller.abort();
  }, [attempt, endpoint, router]);

  function reload() {
    setState({ status: "loading" });
    setAttempt((previous) => previous + 1);
  }

  return { state, reload };
}

export function ActivityFeedback({ status, reload }: {
  status: Exclude<ActivityData<unknown>["status"], "ready">;
  reload: () => void;
}) {
  if (status === "loading") return <p role="status" className="text-muted">正在加载到账记录…</p>;
  if (status === "forbidden") return <p role="alert">当前账号无法查看这家企业的到账记录。</p>;
  if (status === "invalid-query") return <p role="alert">请检查筛选日期或页码。</p>;
  return (
    <div>
      <p role="alert">暂时无法加载到账记录。</p>
      <button type="button" className={`${activityButtonClass} mt-3`} onClick={reload}>重试</button>
    </div>
  );
}

export function ConfirmedReceiptTable({ rows, emptyMessage }: {
  rows: ConfirmedReceipt[];
  emptyMessage: string;
}) {
  if (rows.length === 0) return <p role="status" className="border-y border-line bg-surface p-4 text-muted">{emptyMessage}</p>;

  return (
    <div className="overflow-x-auto">
      <table role="table" aria-label="到账与模拟结算记录" className="w-full text-left text-sm max-sm:block">
        <thead role="rowgroup" className="text-muted max-sm:sr-only">
          <tr role="row" className="[&_th]:px-4 [&_th]:py-3 [&_th]:font-medium">
            <th scope="col">关联收款请求</th>
            <th scope="col" className="text-right">已确认金额</th>
            <th scope="col">渠道</th>
            <th scope="col">模拟净结算</th>
            <th scope="col" className="text-right">确认时间（UTC+8）</th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="divide-y divide-line border-y border-line bg-surface max-sm:block">
          {rows.map((receipt) => (
            <tr role="row" key={receipt.id} className="hover:bg-brand-soft/35 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-x-3 max-sm:gap-y-1 max-sm:p-4 sm:[&_td]:px-4 sm:[&_td]:py-4">
              <td role="cell" className="min-w-0">
                <Link href={`/payment-requests/${encodeURIComponent(receipt.paymentRequestId)}`} className="break-all font-medium text-brand underline-offset-4 hover:underline">{receipt.paymentRequestId}</Link>
                <p className="mt-1 break-all text-xs text-muted">{receipt.id}</p>
              </td>
              <td role="cell" className="text-right font-semibold whitespace-nowrap tabular-nums">{formatRequestedAmount(receipt.amount)} {receipt.currency}</td>
              <td role="cell" className="whitespace-nowrap text-muted max-sm:text-xs">
                {receipt.provider === "SEPOLIA_USDC" ? "Sepolia 测试网" : "模拟银行"}
              </td>
              <td role="cell" className="whitespace-nowrap text-muted tabular-nums max-sm:text-right max-sm:text-xs">
                {receipt.settlement ? `${formatRequestedAmount(receipt.settlement.netAmount)} ${receipt.settlement.currency}` :
                  receipt.provider === "SEPOLIA_USDC" ? "未记录" : "未模拟结算"}
              </td>
              <td role="cell" className="whitespace-nowrap text-muted max-sm:col-span-2 max-sm:text-xs sm:text-right">
                <time dateTime={receipt.confirmedAt}>{activityDateTime.format(new Date(receipt.confirmedAt))}</time>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
