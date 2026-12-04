"use client";

import type { ReactNode } from "react";
import { useMerchantSession } from "@/components/auth/merchant-session";
import { Brand } from "@/components/ui/brand";
import { PreviewNotice } from "@/components/ui/preview-notice";
import { MerchantNavigation } from "./merchant-navigation";

const roleLabels = { OWNER: "所有者", FINANCE: "财务" };

export function MerchantShell({ children }: { children: ReactNode }) {
  const { identity, activeCompany, selectCompany, signOut, signingOut, signOutFailed } =
    useMerchantSession();

  return (
    <div className="merchant-shell">
      <a className="skip-link" href="#main-content">跳至主要内容</a>
      <aside className="merchant-sidebar" aria-label="商户工作区">
        <Brand />
        <MerchantNavigation />
        <p className="merchant-sidebar-footer">
          M1 · 布局预览<br />尚未开放真实资金操作
        </p>
      </aside>
      <div className="merchant-workspace">
        <header className="merchant-topbar">
          {activeCompany ? (
            <div className="flex min-w-0 items-center gap-3">
              <select
                aria-label="当前企业"
                className="min-h-10 min-w-0 max-w-60 truncate rounded-lg border border-line bg-surface px-3 text-sm text-foreground outline-brand focus-visible:outline-2"
                value={activeCompany.id}
                onChange={(event) => selectCompany(event.target.value)}
              >
                {identity.companies.map((company) => (
                  <option key={company.id} value={company.id}>{company.name}</option>
                ))}
              </select>
              <span className="hidden shrink-0 rounded-full bg-brand-soft px-2.5 py-1 text-brand sm:inline">
                {roleLabels[activeCompany.role]}
              </span>
            </div>
          ) : (
            <span className="text-sm">暂无可访问的企业</span>
          )}
          <div className="flex shrink-0 items-center gap-3">
            <span className="hidden max-w-32 truncate text-sm text-foreground sm:block" title={identity.user.email}>
              {identity.user.name}
            </span>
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
          <PreviewNotice />
          {children}
        </main>
      </div>
    </div>
  );
}
