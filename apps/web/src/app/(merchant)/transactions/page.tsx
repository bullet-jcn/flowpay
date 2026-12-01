import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { PlaceholderPanel } from "@/components/ui/placeholder-panel";

export const metadata: Metadata = { title: "资金流水" };

export default function TransactionsPage() {
  return (
    <>
      <PageHeader title="资金流水" description="付款与结算等资金活动的展示区域。" />
      <PlaceholderPanel title="资金活动记录">
        <p>流水查询与导出尚未接入，当前不展示任何资金记录。</p>
      </PlaceholderPanel>
    </>
  );
}
