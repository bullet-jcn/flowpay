import type { ReactNode } from "react";
import { Brand } from "@/components/ui/brand";
import { PreviewNotice } from "@/components/ui/preview-notice";

export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="public-shell">
      <a className="skip-link" href="#main-content">跳至主要内容</a>
      <header className="public-header">
        <Brand />
        <span className="text-sm text-muted">付款页面预览</span>
      </header>
      <main id="main-content" className="public-main" tabIndex={-1}>
        <PreviewNotice />
        {children}
      </main>
      <footer className="public-footer text-xs leading-5 text-muted">
        FlowPay · 当前页面未开放付款操作
      </footer>
    </div>
  );
}
