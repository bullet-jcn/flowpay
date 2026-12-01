import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { PlaceholderPanel } from "@/components/ui/placeholder-panel";

export const metadata: Metadata = { title: "收款请求" };

export default function PaymentRequestsPage() {
  return (
    <>
      <PageHeader
        title="收款请求"
        description="集中查看收款请求及其进度。"
        action={<Link href="/payment-requests/new" className="action-link">创建收款请求</Link>}
      />
      <PlaceholderPanel title="收款请求列表">
        <p>查询、筛选和分页区域将在后续接入，目前没有可展示的请求数据。</p>
      </PlaceholderPanel>
    </>
  );
}
