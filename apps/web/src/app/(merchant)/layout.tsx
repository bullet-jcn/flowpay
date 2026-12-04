import type { ReactNode } from "react";
import { MerchantSession } from "@/components/auth/merchant-session";
import { MerchantShell } from "@/components/layout/merchant-shell";

export default function MerchantLayout({ children }: { children: ReactNode }) {
  return (
    <MerchantSession>
      <MerchantShell>{children}</MerchantShell>
    </MerchantSession>
  );
}
