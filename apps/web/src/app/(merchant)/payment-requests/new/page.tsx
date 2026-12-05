import type { Metadata } from "next";
import { CreatePaymentRequestForm } from "./create-payment-request-form";

export const metadata: Metadata = { title: "创建收款请求" };

export default function NewPaymentRequestPage() {
  return (
    <>
      <h1 className="page-title mb-2">创建收款请求</h1>
      <CreatePaymentRequestForm />
    </>
  );
}
