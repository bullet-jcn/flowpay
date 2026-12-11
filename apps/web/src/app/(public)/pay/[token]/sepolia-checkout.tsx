import type { Address, Hash, Hex } from "viem";
import { formatRequestedAmount } from "@/app/(merchant)/payment-requests/payment-request-display";
import type { DemoUsdQuote } from "@/lib/demo-usd-settlement";
import { SepoliaWallet } from "./sepolia-wallet";

export type SepoliaCheckoutData = {
  paymentCurrency: "USDC";
  requestedAmount: string;
  merchantName: string;
  reference: string;
  recipient: Address;
  tokenContract: Address;
  transferDataSuffix: Hex;
  expired: boolean;
  confirmedTxHash: Hash | null;
  settlementQuote: DemoUsdQuote;
};

export function SepoliaCheckout({ token, paymentRequest }: { token: string; paymentRequest: SepoliaCheckoutData }) {
  const { requestedAmount, merchantName, reference, settlementQuote } = paymentRequest;

  return (
    <div className="grid items-start gap-6 md:grid-cols-[minmax(0,25fr)_minmax(0,33fr)] md:gap-8">
      <div className="contents md:grid md:min-w-0 md:gap-6">
        <section aria-label="买家应付" className="order-1 min-w-0 rounded-2xl bg-[#123c30] p-6 text-white md:order-none md:min-h-[248px]">
          <h2 className="wrap-anywhere text-[17px] leading-[25px] font-medium">{merchantName}</h2>
          <p className="mt-4 text-[13px]">买家应付 · 金额不可修改</p>
          <p className="mt-5 wrap-anywhere text-[36px] leading-[52px] font-medium tabular-nums">{formatRequestedAmount(requestedAmount)}</p>
          <p className="text-base font-medium">测试网 USDC</p>
          <p className="mt-5 wrap-anywhere text-xs leading-5">请求编号 · <span className="font-mono">{reference}</span></p>
        </section>
        <section className="order-3 rounded-xl border border-line bg-surface p-5 md:order-none md:min-h-[186px]">
          <h2 className="text-[15px] font-medium">付款前费用说明</h2>
          <div className="mt-4 space-y-2 text-xs leading-5 text-muted">
            <p>应付金额以本笔收款请求为准。</p>
            <p>商户承担 {settlementQuote.feePercent}% 手续费，共 {formatRequestedAmount(settlementQuote.feeAmount)} USD。</p>
            <p>演示汇率 1:{settlementQuote.exchangeRate}，商户净结算 {formatRequestedAmount(settlementQuote.netAmount)} USD。</p>
            <p>测试网 gas 由付款钱包承担，以钱包确认页面为准。</p>
          </div>
        </section>
      </div>
      <div className="order-2 min-w-0 md:order-none">
        <section className="rounded-2xl border border-line bg-surface p-6 md:min-h-[530px]" aria-labelledby="sepolia-payment-title">
          <h1 id="sepolia-payment-title" className="text-xl leading-[29px] font-medium">测试网 USDC 付款</h1>
          <div className="mt-5 min-h-[74px] rounded-[10px] bg-[#fff4dd] px-4 py-3 text-[#8b5700]">
            <p className="font-medium">仅 Ethereum Sepolia</p>
            <p className="mt-1 text-xs leading-5">请使用该网络的测试网 USDC。</p>
          </div>
          <p className="mt-7 text-sm leading-[22px] text-muted">请通过此付款链接连接钱包并确认转账，系统会自动将交易关联到这张收款单。</p>
          <SepoliaWallet token={token} checkout={paymentRequest} />
        </section>
        <p className="mt-6 wrap-anywhere text-[13px] font-medium text-brand">联系商户时请提供 · {reference}</p>
      </div>
    </div>
  );
}
