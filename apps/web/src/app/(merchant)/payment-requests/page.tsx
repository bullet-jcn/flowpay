import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { PaymentRequestList } from "./payment-request-list";

export const metadata: Metadata = { title: "收款请求" };

export default function PaymentRequestsPage() {
  return (
    <div className="[&>.page-header]:mb-8">
      <PageHeader
        title="收款请求"
        description="查看和筛选当前企业的收款请求。"
        action={<Link href="/payment-requests/new" className="action-link min-w-36">创建收款请求</Link>}
      />
      <Suspense fallback={<p className="text-muted" role="status">正在加载收款请求…</p>}>
        <PaymentRequestList />
      </Suspense>
    </div>
  );
}
