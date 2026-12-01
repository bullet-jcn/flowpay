import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { PlaceholderPanel } from "@/components/ui/placeholder-panel";

export const metadata: Metadata = { title: "创建收款请求" };

export default function NewPaymentRequestPage() {
  return (
    <>
      <Link href="/payment-requests" className="back-link">返回收款请求</Link>
      <PageHeader title="创建收款请求" description="创建流程的独立页面，当前仅预留内容区域。" />
      <PlaceholderPanel title="收款信息">
        <p>填写、核对与创建结果将在后续任务实现，当前不支持提交。</p>
      </PlaceholderPanel>
    </>
  );
}
