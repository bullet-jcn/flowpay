import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { PlaceholderPanel } from "@/components/ui/placeholder-panel";

export const metadata: Metadata = { title: "付款信息" };

export default function PaymentPage() {
  return (
    <>
      <PageHeader title="付款信息" description="独立的客户付款页面，当前不支持付款。" />
      <div className="grid gap-6 md:grid-cols-2">
        <PlaceholderPanel title="收款信息"><p>付款链接对应的收款信息尚未接入。</p></PlaceholderPanel>
        <PlaceholderPanel title="付款指引"><p>付款方式、指引和状态将在后续阶段提供。</p></PlaceholderPanel>
      </div>
    </>
  );
}
