import type { ReactNode } from "react";
import { Brand } from "@/components/ui/brand";
import { PreviewNotice } from "@/components/ui/preview-notice";
import { MerchantNavigation } from "./merchant-navigation";

export function MerchantShell({ children }: { children: ReactNode }) {
  return (
    <div className="merchant-shell">
      <a className="skip-link" href="#main-content">跳至主要内容</a>
      <aside className="merchant-sidebar" aria-label="商户工作区">
        <div>
          <Brand />
          <div className="workspace-label">
            <p className="font-medium">商户工作空间</p>
            <p className="mt-1 text-xs leading-5 text-muted">企业信息尚未接入</p>
          </div>
        </div>
        <MerchantNavigation />
        <p className="merchant-sidebar-footer">
          M1 · 布局预览<br />尚未开放真实资金操作
        </p>
      </aside>
      <div className="merchant-workspace">
        <header className="merchant-topbar">
          <span>工作空间 / 商户后台</span>
          <span>布局与路由预览</span>
        </header>
        <main id="main-content" className="merchant-content" tabIndex={-1}>
          <PreviewNotice />
          {children}
        </main>
      </div>
    </div>
  );
}
