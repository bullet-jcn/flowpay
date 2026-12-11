"use client";

import "viem/window";
import { useEffect, useRef, useState } from "react";
import { BaseError, createWalletClient, custom, erc20Abi, isHash, parseUnits, UserRejectedRequestError, type Address, type Hash } from "viem";
import { sepolia } from "viem/chains";
import type { SepoliaCheckoutData } from "./sepolia-checkout";

type PaymentState =
  | { status: "ready" }
  | { status: "waiting"; hash: Hash }
  | { status: "confirmed"; hash: Hash }
  | { status: "retry"; hash: Hash; message: string; reverted?: boolean };

const actionClass = "action-link w-full cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-65";
const recoveryMessages: Record<string, string> = {
  SEPOLIA_UNAVAILABLE: "暂时无法读取 Sepolia 链上状态。请稍后用同一笔交易重新核验。",
  SEPOLIA_TRANSACTION_REVERTED: "钱包交易执行失败。请先在区块浏览器查看交易结果。",
  SEPOLIA_TRANSFER_MISMATCH: "这笔交易的代币、地址或金额与收款请求不符，请核对钱包记录。",
  SEPOLIA_ORDER_REFERENCE_MISMATCH: "这笔转账缺少本单的订单编号，或属于另一张收款单。请核对钱包记录并联系商户。",
  SEPOLIA_TRANSFER_OUTSIDE_PAYMENT_WINDOW: "转账时间与本次收款请求的有效期不符，请联系商户。",
  SEPOLIA_TRANSACTION_ALREADY_USED: "这笔交易已经用于另一张收款请求，请联系商户。",
};

function savedHash(key: string) {
  try {
    const value = localStorage.getItem(key);
    if (value && isHash(value)) return value;
  } catch {
    // The current page can still track the hash in memory.
  }
  return null;
}

export function SepoliaWallet({ token, checkout }: { token: string; checkout: SepoliaCheckoutData }) {
  const storageKey = `flowpay:sepolia:${token}`;
  const endpoint = `/api/v1/public/pay/${encodeURIComponent(token)}`;
  const [wallet, setWallet] = useState<{ account: Address; chainId: number } | null>(null);
  const [payment, setPayment] = useState<PaymentState>(() => checkout.confirmedTxHash
    ? { status: "confirmed", hash: checkout.confirmedTxHash } : { status: "ready" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [copyLabel, setCopyLabel] = useState("复制收款地址");
  const walletAction = useRef(false);
  const pendingHash = payment.status === "waiting" ? payment.hash : null;

  useEffect(() => {
    if (checkout.confirmedTxHash) return;
    const handle = window.setTimeout(() => {
      const hash = savedHash(storageKey);
      if (hash) setPayment((current) => current.status === "ready" ? { status: "waiting", hash } : current);
    }, 0);
    return () => window.clearTimeout(handle);
  }, [checkout.confirmedTxHash, storageKey]);

  useEffect(() => {
    if (!pendingHash) return;
    const hash = pendingHash;
    const controller = new AbortController();
    let retries = 0;
    let timer: number | undefined;

    async function checkReceipt() {
      const retry = (message: string, reverted = false) => setPayment({ status: "retry", hash, message, reverted });
      try {
        const response = await fetch(`${endpoint}/verify-usdc`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ txHash: hash }),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
        });
        const result = await response.json();
        if (controller.signal.aborted) return;

        if (response.status === 202 && retries < 12) {
          retries++;
          timer = window.setTimeout(() => void checkReceipt(), 4_000);
          return;
        }
        if (response.ok && result.status === "CONFIRMED" && typeof result.txHash === "string" && isHash(result.txHash)) {
          setPayment({ status: "confirmed", hash: result.txHash });
          return;
        }
        retry(response.status === 202 ? "仍在等待链上确认，可以再查一次。" :
          recoveryMessages[result.code] ?? "暂时无法确认到账，可以用同一笔交易重新核验。",
          result.code === "SEPOLIA_TRANSACTION_REVERTED");
      } catch {
        if (!controller.signal.aborted) retry("暂时无法连接核验服务，可以稍后重试。");
      }
    }

    void checkReceipt();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [endpoint, pendingHash]);

  async function runWalletAction(action: "connect" | "switch" | "pay") {
    if (walletAction.current || payment.status !== "ready") return;
    const existing = savedHash(storageKey);
    if (existing) {
      setPayment({ status: "waiting", hash: existing });
      return;
    }
    if (!window.ethereum) {
      setMessage("未检测到浏览器钱包，请在安装测试钱包的浏览器中打开付款链接。");
      return;
    }
    walletAction.current = true;
    setBusy(true);
    setMessage("");
    const client = createWalletClient({ chain: sepolia, transport: custom(window.ethereum) });
    try {
      if (action === "switch") await client.switchChain({ id: sepolia.id });
      const [account] = action === "connect" ? await client.requestAddresses() : await client.getAddresses();
      if (!account) {
        setWallet(null);
        setMessage("请先连接付款钱包。");
        return;
      }
      const chainId = await client.getChainId();
      setWallet({ account, chainId });
      if (action !== "pay" || chainId !== sepolia.id) return;

      const response = await fetch(endpoint, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw new Error("Checkout is unavailable");
      const { paymentRequest }: { paymentRequest: SepoliaCheckoutData } = await response.json();
      if (paymentRequest.confirmedTxHash) {
        setPayment({ status: "confirmed", hash: paymentRequest.confirmedTxHash });
        return;
      }
      if (paymentRequest.expired) {
        setMessage("付款链接已到期，请联系商户。");
        return;
      }
      const hash = await client.writeContract({
        account, address: paymentRequest.tokenContract, abi: erc20Abi, functionName: "transfer",
        args: [paymentRequest.recipient, parseUnits(paymentRequest.requestedAmount, 6)],
        dataSuffix: paymentRequest.transferDataSuffix,
      });
      try { localStorage.setItem(storageKey, hash); } catch { /* The current page keeps the hash. */ }
      setPayment({ status: "waiting", hash });
    } catch (error) {
      const rejected = error instanceof BaseError && error.walk((cause) => cause instanceof UserRejectedRequestError) instanceof UserRejectedRequestError;
      setMessage(rejected ? "已取消钱包操作。" : action === "switch" ?
        "请在钱包中切换到 Ethereum Sepolia，再重新连接。" : "钱包操作未完成，请先检查钱包活动，再重试。");
      if (action === "switch") setWallet(null);
    } finally {
      walletAction.current = false;
      setBusy(false);
    }
  }

  async function copyRecipient() {
    try {
      await navigator.clipboard.writeText(checkout.recipient);
      setCopyLabel("已复制");
    } catch {
      setCopyLabel("请选择地址复制");
    }
  }

  const nextAction = !wallet ? "connect" : wallet.chainId !== sepolia.id ? "switch" : "pay";
  const actionLabels = { connect: "连接测试钱包", switch: "切换到 Ethereum Sepolia", pay: "支付测试网 USDC" };

  return (
    <div>
      <dl className="mt-9 grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] items-start gap-x-3 gap-y-5 text-sm md:mt-18">
        <dt className="text-muted">代币</dt>
        <dd className="font-medium">测试网 USDC</dd>
        <dt className="text-muted">收款目标</dt>
        <dd>
          <span className="font-medium">商户测试钱包</span>
          <p className="mt-1 wrap-anywhere font-mono text-xs text-muted">{checkout.recipient}</p>
          <button type="button" className="mt-1 min-h-9 cursor-pointer text-xs text-brand underline underline-offset-3" onClick={() => void copyRecipient()}>
            {copyLabel}
          </button>
        </dd>
        {wallet && payment.status === "ready" && <>
          <dt className="text-muted">付款钱包</dt>
          <dd className="wrap-anywhere font-mono text-xs">{wallet.account}</dd>
        </>}
      </dl>
      <div className="mt-6 md:mt-5">
        {message && <p role="alert" className="mb-3 text-sm text-red-800">{message}</p>}
        {payment.status === "ready" && !checkout.expired && (
          <button type="button" className={actionClass} disabled={busy} onClick={() => void runWalletAction(nextAction)}>
            {busy ? "等待钱包…" : actionLabels[nextAction]}
          </button>
        )}
        {payment.status === "ready" && checkout.expired && <p role="status">付款链接已到期，请联系商户。</p>}
        {payment.status !== "ready" && (
          <div className="rounded-lg border border-line bg-background p-4 text-sm" role="status">
            <p className="font-medium">{payment.status === "confirmed" ? "测试网 USDC 已确认到账" :
              payment.status === "waiting" ? "正在核验链上付款…" : payment.message}</p>
            <a href={`https://sepolia.etherscan.io/tx/${payment.hash}`} target="_blank" rel="noreferrer"
              className="mt-2 inline-block text-brand underline underline-offset-4">查看链上交易</a>
            {payment.status === "retry" && (
              <button type="button" className={`${actionClass} mt-3`} onClick={() => {
                if (!payment.reverted) {
                  setPayment({ status: "waiting", hash: payment.hash });
                  return;
                }
                try { localStorage.removeItem(storageKey); } catch { /* The failed hash may only exist in memory. */ }
                setPayment({ status: "ready" });
              }}>
                {payment.reverted ? "返回付款" : "重新核验"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
