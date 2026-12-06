import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { MerchantDashboard } from "./merchant-dashboard";

export const metadata: Metadata = { title: "资金总览" };

export default function DashboardPage() {
  return (
    <div className="[&>.page-header]:mb-8">
      <PageHeader
        title="资金总览"
        description="先核对转账申报，再查看已确认的模拟到账。"
        action={<Link href="/payment-requests/new" className="action-link min-w-36">创建收款请求</Link>}
      />
      <MerchantDashboard />
    </div>
  );
}
