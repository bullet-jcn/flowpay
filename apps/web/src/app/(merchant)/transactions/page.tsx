import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { MerchantTransactions } from "./merchant-transactions";

export const metadata: Metadata = { title: "资金流水" };

export default function TransactionsPage() {
  return (
    <>
      <PageHeader title="资金流水" description="查看和导出模拟银行到账、Sepolia 到账及其模拟结算。日期筛选以 UTC+8 为准。" />
      <Suspense fallback={<p className="text-muted" role="status">正在加载到账记录…</p>}>
        <MerchantTransactions />
      </Suspense>
    </>
  );
}
