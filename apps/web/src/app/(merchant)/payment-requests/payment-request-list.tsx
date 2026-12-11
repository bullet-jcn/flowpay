"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useMerchantSession } from "@/components/auth/merchant-session";
import { formatRequestedAmount, paymentRequestStatusLabels } from "./payment-request-display";

type PaymentRequestStatus = keyof typeof paymentRequestStatusLabels;
type ListQuery = { page: number; status: PaymentRequestStatus | null; sort: "newest" | "oldest"; requestId: string };
type PaymentRequestSummary = {
  id: string;
  requestedAmount: string;
  paymentCurrency: string;
  status: PaymentRequestStatus;
  createdAt: string;
  hasPendingTransfer: boolean;
};
type ListResponse = {
  paymentRequests: PaymentRequestSummary[];
  pagination: { page: number; pageSize: number; hasNextPage: boolean } | null;
};
type ListState =
  | { status: "loading" }
  | { status: "forbidden" }
  | { status: "error" }
  | { status: "ready"; result: ListResponse };

const fieldClassName = "min-h-11 min-w-0 rounded-lg border border-line bg-surface px-3 text-foreground outline-brand focus-visible:outline-2";
const pageButtonClassName = "inline-flex min-h-11 min-w-24 items-center justify-center rounded-lg border border-line bg-surface px-4 font-medium hover:bg-brand-soft disabled:cursor-not-allowed disabled:bg-line/60 disabled:text-muted";
const creationDate = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });
const statusOptions: { value: PaymentRequestStatus | null; label: string }[] = [
  { value: null, label: "全部请求" },
  { value: "OPEN", label: paymentRequestStatusLabels.OPEN },
  { value: "CLOSED", label: paymentRequestStatusLabels.CLOSED },
];

function toStatus(value: string | null): PaymentRequestStatus | null {
  return value === "OPEN" || value === "CLOSED" ? value : null;
}

function listSearch({ page, status, sort, requestId }: ListQuery) {
  const params = new URLSearchParams();
  if (requestId) params.set("request", requestId);
  if (status) params.set("status", status);
  if (sort === "oldest") params.set("sort", sort);
  if (page > 1) params.set("page", String(page));
  return params.size > 0 ? `?${params}` : "";
}

function listHref(query: ListQuery) {
  return `/payment-requests${listSearch(query)}`;
}

export function PaymentRequestList() {
  const { activeCompany } = useMerchantSession();
  const router = useRouter();
  const [refresh, setRefresh] = useState(0);
  const searchParams = useSearchParams();
  const page = Number(searchParams.get("page") ?? "1");
  const query: ListQuery = {
    page: Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1,
    status: toStatus(searchParams.get("status")),
    sort: searchParams.get("sort") === "oldest" ? "oldest" : "newest",
    requestId: searchParams.get("request")?.trim() ?? "",
  };

  if (!activeCompany) {
    return <p className="text-muted" role="status">当前账号暂无可访问的企业。</p>;
  }

  const collection = `/api/v1/companies/${encodeURIComponent(activeCompany.id)}/payment-requests`;
  const validRequestId = !query.requestId || /^[A-Za-z0-9_-]{1,128}$/.test(query.requestId);
  const endpoint = query.requestId ? `${collection}/${encodeURIComponent(query.requestId)}` : `${collection}${listSearch(query)}`;

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const requestId = String(new FormData(event.currentTarget).get("request") ?? "").trim();
    router.push(listHref({ ...query, page: 1, requestId }), { scroll: false });
  }

  return (
    <section className="min-w-0" aria-label="收款请求列表">
      <nav className="mb-7 flex flex-wrap gap-2" aria-label="请求状态筛选">
        {statusOptions.map(({ value, label }) => (
          <Link
            key={label}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-line bg-surface px-5 font-medium hover:bg-brand-soft aria-[current=page]:border-brand aria-[current=page]:bg-brand aria-[current=page]:text-white sm:min-w-32"
            href={listHref({ ...query, page: 1, status: value })}
            scroll={false}
            aria-current={value === query.status ? "page" : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>

      <div className="mb-8 grid gap-4 sm:grid-cols-[minmax(0,25rem)_minmax(0,13rem)_auto] sm:gap-6 lg:mb-12">
        <form key={query.requestId} className="min-w-0" onSubmit={search}>
          <label htmlFor="payment-request-search" className="mb-2 block font-medium">搜索请求</label>
          <div className="flex items-center gap-2">
            <input
              className={`${fieldClassName} w-full`}
              id="payment-request-search"
              name="request"
              type="search"
              maxLength={128}
              defaultValue={query.requestId}
              placeholder="输入完整请求编号"
            />
            <button type="submit" className="min-h-11 shrink-0 cursor-pointer rounded-lg border border-line bg-surface px-4 font-medium outline-brand hover:bg-brand-soft focus-visible:outline-2">搜索</button>
            {query.requestId && (
              <Link href={listHref({ ...query, page: 1, requestId: "" })} scroll={false} className="shrink-0 px-1 text-brand underline-offset-4 hover:underline">清除</Link>
            )}
          </div>
        </form>
        <label className="grid content-start gap-2">
          <span className="font-medium">创建时间排序</span>
          <select
            className={fieldClassName}
            value={query.sort}
            onChange={(event) => router.push(listHref({ ...query, page: 1, sort: event.target.value === "oldest" ? "oldest" : "newest" }), { scroll: false })}
          >
            <option value="newest">最新优先</option>
            <option value="oldest">最早优先</option>
          </select>
        </label>
        <button type="button" className="min-h-11 cursor-pointer self-end justify-self-start rounded-lg border border-line bg-surface px-4 font-medium hover:bg-brand-soft" onClick={() => setRefresh((value) => value + 1)}>刷新列表</button>
      </div>

      {/* 企业或查询条件变化时重置结果，加载期间避免闪出上一次的数据。 */}
      {validRequestId ? (
        <ListResults key={`${endpoint}|${listSearch(query)}|${refresh}`} endpoint={endpoint} query={query} />
      ) : (
        <p className="border-y border-line bg-surface p-6 text-muted" role="status">请输入有效的请求编号。</p>
      )}

      <aside className="preview-notice mt-8" aria-label="状态说明">
        <strong className="block font-medium">付款与结算分别追踪</strong>
        <p>打开收款请求详情可查看已到账金额和该笔请求的结算进度。</p>
      </aside>
    </section>
  );
}

function ListResults({ endpoint, query }: { endpoint: string; query: ListQuery }) {
  const router = useRouter();
  const [state, setState] = useState<ListState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const { requestId, status } = query;

  useEffect(() => {
    const controller = new AbortController();

    async function loadList() {
      try {
        const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
        if (controller.signal.aborted) return;

        if (response.status === 401) {
          router.replace("/login");
          return;
        }
        if (response.status === 403) {
          setState({ status: "forbidden" });
          return;
        }
        if (requestId && response.status === 404) {
          setState({ status: "ready", result: { paymentRequests: [], pagination: null } });
          return;
        }
        if (!response.ok) throw new Error("Could not load the payment requests");

        let result: ListResponse;
        if (requestId) {
          const { paymentRequest }: { paymentRequest: PaymentRequestSummary } = await response.json();
          const matchesStatus = !status || paymentRequest.status === status;
          result = { paymentRequests: matchesStatus ? [paymentRequest] : [], pagination: null };
        } else {
          result = await response.json();
        }
        if (!controller.signal.aborted) setState({ status: "ready", result });
      } catch {
        if (!controller.signal.aborted) setState({ status: "error" });
      }
    }

    void loadList();
    return () => controller.abort();
  }, [attempt, endpoint, requestId, router, status]);

  if (state.status === "loading") {
    return <p className="border-y border-line bg-surface p-6 text-muted" role="status">正在加载收款请求…</p>;
  }
  if (state.status === "forbidden") {
    return <p role="alert">当前账号无法查看这家企业的收款请求。</p>;
  }
  if (state.status === "error") {
    return (
      <div>
        <p role="alert">暂时无法加载收款请求。</p>
        <button type="button" className="action-link mt-4 cursor-pointer" onClick={() => {
          setState({ status: "loading" });
          setAttempt((previous) => previous + 1);
        }}>重试</button>
      </div>
    );
  }

  const { paymentRequests, pagination } = state.result;
  const emptyMessage = requestId ? "没有找到符合条件的请求编号。" :
    query.page > 1 ? "这一页没有收款请求。" :
    query.status ? "没有符合筛选条件的收款请求。" : "当前企业还没有收款请求。";

  return (
    <>
      <div className="overflow-x-auto">
        <table role="table" aria-label="收款请求" className="w-full text-left text-sm max-sm:block">
          <thead role="rowgroup" className="text-muted max-sm:sr-only">
            <tr role="row" className="[&_th]:px-4 [&_th]:py-3 [&_th]:font-medium">
              <th scope="col" className="w-[35%]">请求编号</th>
              <th scope="col" className="w-[24%] text-right">应付金额</th>
              <th scope="col" className="w-[19%]">请求状态</th>
              <th scope="col">创建日期</th>
            </tr>
          </thead>
          <tbody role="rowgroup" className="divide-y divide-line border-b border-line bg-surface max-sm:block">
            {paymentRequests.map((item) => (
              <tr role="row" key={item.id} className="transition-colors hover:bg-brand-soft/35 focus-within:bg-brand-soft/35 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-x-3 max-sm:gap-y-1 max-sm:px-4 max-sm:py-3 sm:[&_td]:px-4 sm:[&_td]:py-6">
                <td role="cell" className="min-w-0">
                  <Link className="inline-block break-all rounded-sm font-medium text-brand underline-offset-4 hover:underline focus-visible:underline" href={`/payment-requests/${encodeURIComponent(item.id)}`}>
                    {item.id}
                  </Link>
                </td>
                <td role="cell" className="text-right font-medium whitespace-nowrap tabular-nums">{formatRequestedAmount(item.requestedAmount)} {item.paymentCurrency}</td>
                <td role="cell" className="whitespace-nowrap max-sm:text-xs max-sm:text-muted">
                  {paymentRequestStatusLabels[item.status]}
                  {item.hasPendingTransfer && <span className="ml-2 rounded-full bg-brand-soft px-2 py-1 text-xs font-medium text-brand">待核对</span>}
                </td>
                <td role="cell" className="whitespace-nowrap max-sm:text-right max-sm:text-xs max-sm:text-muted"><time dateTime={item.createdAt}>{creationDate.format(new Date(item.createdAt))}</time></td>
              </tr>
            ))}
            {paymentRequests.length === 0 && (
              <tr role="row" className="max-sm:block">
                <td role="cell" colSpan={4} className="p-6 text-muted max-sm:block"><p role="status">{emptyMessage}</p></td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {pagination ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 px-1 sm:px-4">
          <p className="text-sm text-muted">第 {pagination.page} 页 · 每页 {pagination.pageSize} 条</p>
          <nav aria-label="收款请求分页" className="flex flex-wrap items-center gap-2 sm:gap-3">
            {pagination.page > 1 && paymentRequests.length === 0 && (
              <Link className="px-2 text-sm text-brand underline-offset-4 hover:underline" href={listHref({ ...query, page: 1 })} scroll={false}>返回第一页</Link>
            )}
            {pagination.page > 1 ? (
              <Link className={pageButtonClassName} href={listHref({ ...query, page: pagination.page - 1 })} scroll={false}>上一页</Link>
            ) : <button type="button" className={pageButtonClassName} disabled>上一页</button>}
            {pagination.hasNextPage ? (
              <Link className={pageButtonClassName} href={listHref({ ...query, page: pagination.page + 1 })} scroll={false}>下一页</Link>
            ) : <button type="button" className={pageButtonClassName} disabled>下一页</button>}
          </nav>
        </div>
      ) : (
        <p className="mt-4 px-1 text-sm text-muted sm:px-4">匹配 {paymentRequests.length} 条请求</p>
      )}
    </>
  );
}
