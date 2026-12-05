import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { PaymentRequestDetail } from "./payment-request-detail";

export const metadata: Metadata = { title: "收款请求详情" };

export default async function PaymentRequestDetailPage({
  params,
}: PageProps<"/payment-requests/[id]">) {
  const { id } = await params;

  return (
    <>
      <Link href="/payment-requests" className="back-link">返回收款请求</Link>
      <PageHeader title="收款请求详情" description="查看请求金额、币种和状态。" />
      <PaymentRequestDetail id={id} />
    </>
  );
}
