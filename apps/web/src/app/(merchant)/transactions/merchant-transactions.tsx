"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMerchantSession } from "@/components/auth/merchant-session";
import { ActivityFeedback, activityButtonClass, ConfirmedReceiptTable, useMerchantActivity, type ConfirmedReceipt } from "../merchant-activity";

type DateFilters = { from: string; to: string };
type TransactionPage = {
  transactions: ConfirmedReceipt[];
  pagination: { page: number; pageSize: number; hasNextPage: boolean };
};

function queryString({ from, to }: DateFilters, page = 1) {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (page > 1) params.set("page", String(page));
  return params.size > 0 ? `?${params}` : "";
}

const dateInputClass = "min-h-11 min-w-0 rounded-lg border border-line bg-surface px-3 outline-brand focus-visible:outline-2";

export function MerchantTransactions() {
  const { activeCompany } = useMerchantSession();
  const params = useSearchParams();
  const filters = { from: params.get("from") ?? "", to: params.get("to") ?? "" };
  const rawPage = Number(params.get("page") ?? "1");
  const page = Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= 10_000 ? rawPage : 1;

  if (!activeCompany) return <p className="text-muted" role="status">当前账号暂无可访问的企业。</p>;

  const collection = `/api/v1/companies/${encodeURIComponent(activeCompany.id)}/transactions`;
  const endpoint = collection + queryString(filters, page);
  const exportEndpoint = `${collection}/export${queryString(filters)}`;
  return (
    <section className="min-w-0" aria-label="到账与模拟结算流水">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <TransactionFilters key={queryString(filters)} filters={filters} />
        <ExportButton key={exportEndpoint} endpoint={exportEndpoint} />
      </div>
      <TransactionResults key={endpoint} endpoint={endpoint} filters={filters} />
    </section>
  );
}

function TransactionFilters({ filters }: { filters: DateFilters }) {
  const router = useRouter();
  const [error, setError] = useState("");

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const from = String(fields.get("from") ?? "");
    const to = String(fields.get("to") ?? "");
    if (from && to && from > to) {
      setError("结束日期应在开始日期当天或之后。");
      return;
    }
    setError("");
    router.push(`/transactions${queryString({ from, to })}`, { scroll: false });
  }

  return (
    <form onSubmit={applyFilters}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1.5 text-sm font-medium">开始日期<input name="from" className={dateInputClass} type="date" defaultValue={filters.from} /></label>
        <label className="grid gap-1.5 text-sm font-medium">结束日期<input name="to" className={dateInputClass} type="date" defaultValue={filters.to} /></label>
        <button type="submit" className={activityButtonClass}>筛选</button>
        {(filters.from || filters.to) && <Link href="/transactions" className={activityButtonClass} scroll={false}>清除</Link>}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
    </form>
  );
}

function ExportButton({ endpoint }: { endpoint: string }) {
  const router = useRouter();
  const active = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => active.current?.abort(), []);

  async function exportFile() {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError("");

    try {
      const response = await fetch(endpoint, { cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]) });
      if (controller.signal.aborted) return;
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      if (response.status === 422) {
        setError("导出记录超过 5,000 条，请缩小日期范围。");
        return;
      }
      if (!response.ok) throw new Error("Could not export transactions");

      const file = await response.blob();
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = "flowpay-demo-receipts.csv";
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch {
      if (!controller.signal.aborted) setError("暂时无法导出，请检查筛选条件后重试。");
    } finally {
      if (!controller.signal.aborted) {
        active.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <div>
      <button type="button" disabled={busy} className={activityButtonClass} onClick={() => void exportFile()}>{busy ? "正在导出…" : "导出 CSV"}</button>
      {error && <p className="mt-2 text-sm text-red-800" role="alert">{error}</p>}
    </div>
  );
}

function TransactionResults({ endpoint, filters }: { endpoint: string; filters: DateFilters }) {
  const { state, reload } = useMerchantActivity<TransactionPage>(endpoint);
  if (state.status !== "ready") return <ActivityFeedback status={state.status} reload={reload} />;

  const { transactions, pagination } = state.data;
  const { page, pageSize, hasNextPage } = pagination;
  const pageHref = (number: number) => `/transactions${queryString(filters, number)}`;
  return (
    <>
      <ConfirmedReceiptTable rows={transactions} emptyMessage="当前日期范围没有已确认的到账记录。" />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">第 {page} 页 · 每页 {pageSize} 条</p>
        <nav className="flex flex-wrap gap-2" aria-label="资金流水分页">
          <button className={activityButtonClass} type="button" onClick={reload}>刷新流水</button>
          {page > 1
            ? <Link className={activityButtonClass} href={pageHref(page - 1)} scroll={false}>上一页</Link>
            : <button className={activityButtonClass} type="button" disabled>上一页</button>}
          {hasNextPage
            ? <Link className={activityButtonClass} href={pageHref(page + 1)} scroll={false}>下一页</Link>
            : <button className={activityButtonClass} type="button" disabled>下一页</button>}
        </nav>
      </div>
    </>
  );
}
