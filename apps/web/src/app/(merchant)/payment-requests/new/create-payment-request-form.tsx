"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { isAddress, zeroAddress } from "viem";
import { useMerchantSession } from "@/components/auth/merchant-session";
import { formatRequestedAmount, normalizePaymentRequestAmount } from "../payment-request-display";

type Terms = { amount: string; direction: "bank" | "sepolia"; recipient: string };
type Submission = Terms & { idempotencyKey: string };
type Draft = Terms & ({ step: "edit" } | { step: "review"; idempotencyKey?: string });

const panelClassName = "rounded-(--radius-panel) border border-line bg-surface";
const secondaryActionClassName = "inline-flex min-h-11 items-center justify-center rounded-lg border border-line bg-surface px-5 font-medium outline-brand hover:bg-brand-soft focus-visible:outline-2 sm:min-w-32";
const directions = [{ key: "bank", label: "银行 USD → USDC" }, { key: "sepolia", label: "测试网 USDC → 模拟 USD" }] as const;

function loadDraft(storageKey: string): Draft {
  try {
    const saved: Partial<Submission> | null = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
    const direction = saved?.direction === "sepolia" ? "sepolia" : "bank";
    const recipient = typeof saved?.recipient === "string" ? saved.recipient : "";
    if (
      typeof saved?.amount === "string" && normalizePaymentRequestAmount(saved.amount, direction === "sepolia" ? 6 : 2) === saved.amount &&
      (direction === "bank" || isAddress(recipient)) &&
      typeof saved.idempotencyKey === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(saved.idempotencyKey)
    ) {
      return { step: "review", amount: saved.amount, direction, recipient, idempotencyKey: saved.idempotencyKey };
    }
  } catch {
    // A draft can still be created when browser storage is unavailable.
  }

  return { step: "edit", amount: "", direction: "bank", recipient: "" };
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
  const isSepolia = draft.direction === "sepolia";
  const paymentCurrency = isSepolia ? "USDC" : "USD";
  const settlementCurrency = isSepolia ? "USD" : "USDC";
  const method = isSepolia ? "Ethereum Sepolia 测试网 USDC" : "模拟银行 USD";
  const maxDecimals = isSepolia ? 6 : 2;

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current) return;
    setMessage("");

    if (draft.step === "edit") {
      const amount = normalizePaymentRequestAmount(draft.amount, maxDecimals);
      if (amount === null) {
        setMessage(`请输入大于 0 的金额，最多 12 位整数和 ${maxDecimals} 位小数。`);
        return;
      }
      const recipient = draft.recipient.trim();
      if (isSepolia && (!isAddress(recipient) || recipient.toLowerCase() === zeroAddress)) {
        setMessage("请输入有效的 Sepolia 测试收款地址。");
        return;
      }

      setDraft({ ...draft, step: "review", amount, recipient });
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
      saveSubmission(storageKey, { amount: draft.amount, direction: draft.direction, recipient: draft.recipient, idempotencyKey });
      setDraft({ ...draft, idempotencyKey });

      const response = await fetch(`/api/v1/companies/${encodeURIComponent(company.id)}/payment-requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({
          requestedAmount: draft.amount,
          paymentCurrency,
          settlementCurrency,
          ...(isSepolia && { sepoliaRecipient: draft.recipient }),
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
        setDraft({ step: "edit", amount: draft.amount, direction: draft.direction, recipient: draft.recipient });
        setMessage("请核对收款信息后重新提交。");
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
  const normalizedDraftAmount = normalizePaymentRequestAmount(draft.amount, maxDecimals);
  const formattedAmount = normalizedDraftAmount ? `${formatRequestedAmount(normalizedDraftAmount)} ${paymentCurrency}` : "—";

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
                {directions.map(({ key, label }) => (
                  <button key={key} type="button" aria-pressed={draft.direction === key}
                    className="min-h-11 cursor-pointer rounded-lg border border-line bg-background px-3 py-2 text-center font-medium aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-white"
                    onClick={() => { setDraft({ ...draft, step: "edit", direction: key }); setMessage(""); }}>
                    {label}
                  </button>
                ))}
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
                    setDraft({ ...draft, step: "edit", amount: event.target.value });
                    setMessage("");
                  }}
                  className="min-h-11 min-w-0 flex-1 rounded-lg px-3 text-base tabular-nums outline-none placeholder:text-muted"
                />
                <span className="border-l border-line px-4 text-sm text-muted" aria-hidden="true">{paymentCurrency}</span>
              </div>
              <p id="amount-hint" className="mt-2 text-sm text-muted">以 {paymentCurrency} 填写大于 0 的金额，最多 {maxDecimals} 位小数。</p>
            </div>

            {isSepolia && (
              <label className="block font-medium">
                Sepolia 测试收款地址
                <input type="text" required value={draft.recipient} placeholder="0x…" autoComplete="off"
                  spellCheck={false} className="mt-2 block min-h-11 w-full rounded-lg border border-line bg-surface px-3 font-normal"
                  aria-describedby="sepolia-recipient-hint"
                  onChange={(event) => { setDraft({ ...draft, step: "edit", recipient: event.target.value }); setMessage(""); }} />
                <span id="sepolia-recipient-hint" className="mt-2 block text-sm font-normal text-muted">同一个测试钱包地址可以用于多张收款单。</span>
              </label>
            )}
            <dl className="grid gap-5 [&_dt]:mb-2 [&_dt]:font-medium [&_dd]:rounded-lg [&_dd]:border [&_dd]:border-line [&_dd]:px-3 [&_dd]:py-3">
              <div><dt>付款方式</dt><dd className="text-muted">{method}</dd></div>
              <div><dt>收款企业</dt><dd className="break-words text-muted">{company.name}</dd></div>
            </dl>
          </>
        ) : (
          <section className={`${panelClassName} p-(--space-panel)`} aria-labelledby="payment-review-heading">
            <h2 id="payment-review-heading" className="text-xl font-semibold" aria-live="polite">核对收款请求</h2>
            <dl className="mt-5 grid gap-5 rounded-lg [&_dt]:text-sm [&_dt]:text-muted [&_dd]:mt-1 [&_dd]:font-medium sm:grid-cols-2">
              <div><dt>收款企业</dt><dd className="break-words">{company.name}</dd></div>
              <div><dt>买家应付金额</dt><dd className="tabular-nums">{formattedAmount}</dd></div>
              <div><dt>付款方式</dt><dd>{method}</dd></div>
              <div><dt>结算币种</dt><dd>{settlementCurrency}</dd></div>
              {isSepolia && <div className="sm:col-span-2"><dt>测试收款地址</dt><dd className="break-all">{draft.recipient}</dd></div>}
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
              setDraft({ step: "edit", amount: draft.amount, direction: draft.direction, recipient: draft.recipient });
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
