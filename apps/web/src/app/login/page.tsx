import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";
import { Brand } from "@/components/ui/brand";

export const metadata: Metadata = { title: "商户登录" };

export default function LoginPage() {
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-md content-center px-5 py-12">
      <div className="rounded-xl border border-line bg-surface p-7 shadow-sm sm:p-9">
        <Brand />
        <h1 className="mt-7 mb-6 text-2xl font-semibold">登录商户后台</h1>
        <LoginForm />
      </div>
    </main>
  );
}
