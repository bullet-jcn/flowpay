"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMerchantSession } from "@/components/auth/merchant-session";
import { formatRequestedAmount } from "../payment-request-display";

type Submission = { amount: string; idempotencyKey: string };
type Draft =
  | { step: "edit"; amount: string }
  | { step: "review"; amount: string; idempotencyKey?: string };

const panelClassName = "rounded-(--radius-panel) border border-line bg-surface";
const secondaryActionClassName = "inline-flex min-h-11 items-center justify-center rounded-lg border border-line bg-surface px-5 font-medium outline-brand hover:bg-brand-soft focus-visible:outline-2 sm:min-w-32";

function normalizeAmount(input: string) {
  const amount = input.trim();
  if (!/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(amount) || !/[1-9]/.test(amount)) {
    return null;
  }

  const [whole, cents = ""] = amount.split(".");
  return `${whole}.${cents.padEnd(2, "0")}`;
}

function loadDraft(storageKey: string): Draft {
  try {
    const saved: Partial<Submission> | null = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
    if (
      typeof saved?.amount === "string" && normalizeAmount(saved.amount) === saved.amount &&
      typeof saved.idempotencyKey === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(saved.idempotencyKey)
    ) {
      return { step: "review", amount: saved.amount, idempotencyKey: saved.idempotencyKey };
    }
  } catch {
    // A draft can still be created when browser storage is unavailable.
  }

  return { step: "edit", amount: "" };
}

function saveSubmission(storageKey: string, submission: Submission | null) {
  try {
    if (submission) sessionStorage.setItem(storageKey, JSON.stringify(submission));
    else sessionStorage.removeItem(storageKey);
  } catch {
    // The current form can still retry with its in-memory idempotency key.
  }
}

export function CreatePaymentRequestForm() {
  const { activeCompany, identity } = useMerchantSession();
  if (!activeCompany) {
    return <p className="text-muted" role="status">当前账号暂无可访问的企业。</p>;
  }

  const storageKey = `flowpay:payment-request:${identity.user.id}:${activeCompany.id}`;
  return <PaymentRequestForm key={storageKey} company={activeCompany} storageKey={storageKey} />;
}

function PaymentRequestForm({
  company,
  storageKey,
}: {
  company: { id: string; name: string };
  storageKey: string;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(() => loadDraft(storageKey));
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current) return;
    setMessage("");

    if (draft.step === "edit") {
      const amount = normalizeAmount(draft.amount);
      if (amount === null) {
        setMessage("请输入大于 0 的金额，最多 12 位整数和两位小数。");
        return;
      }

      setDraft({ step: "review", amount });
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setSubmitting(true);
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    let leavingPage = false;

    try {
      const idempotencyKey = draft.idempotencyKey ?? crypto.randomUUID();
      // 请求可能已入库但响应丢失，发送前记下金额和键，刷新后仍可重试。
      saveSubmission(storageKey, { amount: draft.amount, idempotencyKey });
      setDraft({ ...draft, idempotencyKey });

      const response = await fetch(`/api/v1/companies/${encodeURIComponent(company.id)}/payment-requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({
          requestedAmount: draft.amount,
          paymentCurrency: "USD",
          settlementCurrency: "USDC",
        }),
        signal: controller.signal,
      });
      if (request.current !== controller) return;

      if (response.status === 401) {
        router.replace("/login");
        leavingPage = true;
        return;
      }

      if (response.status === 403) {
        setMessage("当前账号无法为这家企业创建收款请求。");
        return;
      }

      if (response.status === 400 || response.status === 409) {
        saveSubmission(storageKey, null);
        setDraft({ step: "edit", amount: draft.amount });
        setMessage(response.status === 409 ? "本次提交发生冲突，请核对后重新提交。" : "请核对收款金额后重新提交。");
        return;
      }

      if (response.status !== 201) throw new Error("Could not confirm creation");

      const result: { id?: unknown } | null = await response.json();
      if (typeof result?.id !== "string" || !result.id) throw new Error("Missing payment request ID");
      if (request.current !== controller) return;

      saveSubmission(storageKey, null);
      router.replace(`/payment-requests/${encodeURIComponent(result.id)}`);
      leavingPage = true;
    } catch {
      if (request.current === controller) {
        setMessage("创建结果暂未确认。重试会沿用本次提交。");
      }
    } finally {
      window.clearTimeout(timeout);
      if (request.current === controller && !leavingPage) {
        request.current = null;
        setSubmitting(false);
      }
    }
  }

  const reviewing = draft.step === "review";
  const submitLabel = reviewing ? (draft.idempotencyKey ? "重试提交" : "确认创建") : "下一步 · 核对信息";
  const normalizedDraftAmount = normalizeAmount(draft.amount);
  const formattedAmount = normalizedDraftAmount ? `${formatRequestedAmount(normalizedDraftAmount)} USD` : "—";

  return (
    <form
      method="post"
      onSubmit={submit}
      className="grid min-w-0 items-start gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1.73fr)_minmax(0,1fr)] lg:gap-y-8"
    >
      <ol aria-label="创建进度" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted lg:col-span-2">
        <li aria-current={!reviewing ? "step" : undefined} className="aria-[current=step]:font-semibold aria-[current=step]:text-brand">1 填写信息</li>
        <li aria-current={reviewing ? "step" : undefined} className="flex gap-3 aria-[current=step]:font-semibold aria-[current=step]:text-brand">
          <span aria-hidden="true" className="font-normal text-muted">/</span>
          <span>2 核对并创建</span>
        </li>
      </ol>

      <div className="grid min-w-0 gap-6 lg:gap-8">
        {!reviewing ? (
          <>
            <section className={`${panelClassName} p-4`} aria-labelledby="payment-direction-heading">
              <h2 id="payment-direction-heading" className="mb-3 text-sm text-muted">付款 → 结算</h2>
              <div className="grid gap-2 sm:grid-cols-2">
                <p className="flex min-h-11 items-center justify-center rounded-lg bg-brand px-3 text-center font-medium text-white">银行 USD → USDC</p>
                <p className="flex min-h-11 flex-wrap items-center justify-center gap-x-2 rounded-lg border border-line bg-background px-3 py-2 text-center font-medium text-muted">
                  USDC → 美元 <span className="text-xs font-normal">待开放</span>
                </p>
              </div>
            </section>

            <div>
              <label className="mb-2 block font-medium" htmlFor="requested-amount">买家应付金额</label>
              <div className="flex min-h-11 items-center rounded-lg border border-line bg-surface focus-within:outline-2 focus-within:outline-brand">
                <input
                  id="requested-amount"
                  name="requestedAmount"
                  type="text"
                  inputMode="decimal"
                  required
                  placeholder="0.00"
                  value={draft.amount}
                  aria-invalid={Boolean(message && normalizedDraftAmount === null) || undefined}
                  aria-describedby={message ? "amount-hint payment-request-form-message" : "amount-hint"}
                  onChange={(event) => {
                    setDraft({ step: "edit", amount: event.target.value });
                    setMessage("");
                  }}
                  className="min-h-11 min-w-0 flex-1 rounded-lg px-3 text-base tabular-nums outline-none placeholder:text-muted"
                />
                <span className="border-l border-line px-4 text-sm text-muted" aria-hidden="true">USD</span>
              </div>
              <p id="amount-hint" className="mt-2 text-sm text-muted">以 USD 填写大于 0 的金额，最多两位小数。</p>
            </div>

            <dl className="grid gap-5 [&_dt]:mb-2 [&_dt]:font-medium [&_dd]:rounded-lg [&_dd]:border [&_dd]:border-line [&_dd]:px-3 [&_dd]:py-3">
              <div><dt>付款方式</dt><dd className="text-muted">模拟银行 USD</dd></div>
              <div><dt>收款企业</dt><dd className="break-words text-muted">{company.name}</dd></div>
            </dl>
          </>
        ) : (
          <section className={`${panelClassName} p-(--space-panel)`} aria-labelledby="payment-review-heading">
            <h2 id="payment-review-heading" className="text-xl font-semibold" aria-live="polite">核对收款请求</h2>
            <dl className="mt-5 grid gap-5 rounded-lg [&_dt]:text-sm [&_dt]:text-muted [&_dd]:mt-1 [&_dd]:font-medium sm:grid-cols-2">
              <div><dt>收款企业</dt><dd className="break-words">{company.name}</dd></div>
              <div><dt>买家应付金额</dt><dd className="tabular-nums">{formattedAmount}</dd></div>
              <div><dt>付款方式</dt><dd>模拟银行 USD</dd></div>
              <div><dt>结算币种</dt><dd>USDC</dd></div>
            </dl>
          </section>
        )}

        {message && <p id="payment-request-form-message" className="text-sm text-red-800" role="alert">{message}</p>}
        {reviewing && draft.idempotencyKey && !submitting && !message && (
          <p className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-muted" role="status">上次提交的结果尚未确认，可以重试。</p>
        )}
      </div>

      <aside className={`${panelClassName} p-(--space-panel)`} aria-labelledby="quote-summary-heading">
        <h2 id="quote-summary-heading" className="text-xl font-semibold">报价摘要</h2>
        <dl className="mt-5 divide-y divide-line [&_dd]:text-right [&_dd]:tabular-nums [&_dt]:text-muted">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
            <dt>买家应付</dt><dd className="font-semibold"><output htmlFor={!reviewing ? "requested-amount" : undefined}>{formattedAmount}</output></dd>
          </div>
          <div className="flex justify-between gap-4 py-3"><dt>演示汇率</dt><dd className="text-muted">—</dd></div>
          <div className="flex justify-between gap-4 py-3"><dt>商户手续费</dt><dd className="text-muted">—</dd></div>
          <div className="flex justify-between gap-4 py-3"><dt>预计净结算</dt><dd className="text-muted">—</dd></div>
        </dl>
        <p className="mt-2 border-t border-line pt-4 text-sm text-muted">汇率、手续费和预计净结算将在报价接入后显示。</p>
      </aside>

      <div className="flex flex-wrap justify-between gap-3 border-t border-line pt-4 lg:col-start-1">
        {reviewing && !draft.idempotencyKey ? (
          <button
            type="button"
            className={`${secondaryActionClassName} cursor-pointer`}
            onClick={() => {
              setDraft({ step: "edit", amount: draft.amount });
              setMessage("");
            }}
          >
            返回修改
          </button>
        ) : (
          <Link href="/payment-requests" className={secondaryActionClassName}>{reviewing ? "返回收款请求" : "取消"}</Link>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="action-link cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 sm:min-w-44"
        >
          {submitting ? "正在提交…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
