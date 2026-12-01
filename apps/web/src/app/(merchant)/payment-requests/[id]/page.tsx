import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { PlaceholderPanel } from "@/components/ui/placeholder-panel";

export const metadata: Metadata = { title: "收款请求详情" };

export default async function PaymentRequestDetailPage({
  params,
}: PageProps<"/payment-requests/[id]">) {
  const { id } = await params;

  return (
    <>
      <Link href="/payment-requests" className="back-link">返回收款请求</Link>
      <PageHeader title="收款请求详情" description="收款与结算进度的详情区域。" />
      <p className="mb-6 break-all text-sm text-muted">请求标识：{id}（尚未查询实际请求）</p>
      <div className="grid gap-6">
        <PlaceholderPanel title="请求信息"><p>收款请求信息尚未接入。</p></PlaceholderPanel>
        <div className="grid gap-6 md:grid-cols-2">
          <PlaceholderPanel title="收款进度"><p>付款记录与到账状态尚未接入。</p></PlaceholderPanel>
          <PlaceholderPanel title="结算进度"><p>结算状态尚未接入。</p></PlaceholderPanel>
        </div>
        <PlaceholderPanel title="事件时间线"><p>事件记录将在后续任务提供。</p></PlaceholderPanel>
      </div>
    </>
  );
}
