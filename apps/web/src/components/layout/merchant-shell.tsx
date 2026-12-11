"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useMerchantSession } from "@/components/auth/merchant-session";
import { Brand } from "@/components/ui/brand";
import { PreviewNotice } from "@/components/ui/preview-notice";
import { merchantNavigation, MerchantNavigation } from "./merchant-navigation";

const roleLabels = { OWNER: "所有者", FINANCE: "财务" };

export function MerchantShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { identity, activeCompany, selectCompany, signOut, signingOut, signOutFailed } =
    useMerchantSession();
  const currentSection = merchantNavigation.find(({ href }) => pathname === href || pathname.startsWith(`${href}/`));

  return (
    <div className="merchant-shell">
      <a className="skip-link" href="#main-content">跳至主要内容</a>
      <aside className="merchant-sidebar" aria-label="商户工作区">
        <div className="merchant-sidebar-brand">
          <Brand />
          <p className="mt-1.5 hidden w-fit rounded-full bg-background px-4 py-1 text-xs font-medium text-muted md:block">V1.0 · 演示环境</p>
        </div>
        <div className="merchant-company">
          {activeCompany ? (
            <select
              aria-label="当前企业"
              className="merchant-company-select"
              value={activeCompany.id}
              onChange={(event) => selectCompany(event.target.value)}
            >
              {identity.companies.map((company) => (
                <option key={company.id} value={company.id}>{company.name}</option>
              ))}
            </select>
          ) : (
            <span className="truncate">暂无可访问的企业</span>
          )}
          <p className="merchant-company-label">商户工作空间</p>
        </div>
        <MerchantNavigation />
        <div className="merchant-sidebar-footer">
          <p className="text-xs leading-5">银行到账和 USD 结算为模拟。<br />FlowPay 不托管资金。</p>
          <p className="mt-6 truncate font-medium text-foreground" title={identity.user.email}>{identity.user.name}{activeCompany && ` · ${roleLabels[activeCompany.role]}`}</p>
        </div>
      </aside>
      <div className="merchant-workspace">
        <header className="merchant-topbar">
          <p className="truncate text-sm">工作空间{currentSection && ` / ${currentSection.label}`}</p>
          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              className="min-h-10 cursor-pointer rounded-lg border border-line px-3 text-sm text-foreground outline-brand hover:bg-background focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-60"
              onClick={signOut}
              disabled={signingOut}
            >
              {signingOut ? "正在退出…" : "退出登录"}
            </button>
          </div>
        </header>
        <main id="main-content" className="merchant-content" tabIndex={-1}>
          {signOutFailed && (
            <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800" role="alert">
              暂时无法退出登录，请重试。
            </p>
          )}
          <PreviewNotice
            title="演示环境 · 请勿转入真实资金"
            description="银行到账与 USD 结算均为模拟。钱包付款仅使用 Ethereum Sepolia 测试网 USDC。"
          />
          {children}
        </main>
      </div>
    </div>
  );
}
