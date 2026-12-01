import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { PlaceholderPanel } from "@/components/ui/placeholder-panel";

export const metadata: Metadata = { title: "商户总览" };

export default function DashboardPage() {
  return (
    <>
      <PageHeader
        title="商户总览"
        description="查看账户、待办和近期收款。"
        action={<Link href="/payment-requests/new" className="action-link">创建收款请求</Link>}
      />
      <div className="grid gap-6 md:grid-cols-2">
        <PlaceholderPanel title="账户概览"><p>账户信息尚未接入。</p></PlaceholderPanel>
        <PlaceholderPanel title="待关注事项"><p>待办内容将在后续阶段提供。</p></PlaceholderPanel>
        <div className="md:col-span-2">
          <PlaceholderPanel title="近期收款"><p>收款记录尚未接入。</p></PlaceholderPanel>
        </div>
      </div>
    </>
  );
}
