import type { ReactNode } from "react";
import { Brand } from "@/components/ui/brand";
import { PreviewNotice } from "@/components/ui/preview-notice";

export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="public-shell">
      <a className="skip-link" href="#main-content">跳至主要内容</a>
      <header className="public-header">
        <div className="[&_span]:text-[28px]"><Brand /></div>
        <span className="text-sm text-muted">简体中文</span>
      </header>
      <main id="main-content" className="public-main" tabIndex={-1}>
        <PreviewNotice title="演示环境 · 请勿转入真实资金"
          description="银行收款和 USD 结算均为模拟。钱包付款仅使用 Ethereum Sepolia 测试币，资金由钱包直接转入收款地址。" />
        {children}
      </main>
    </div>
  );
}
