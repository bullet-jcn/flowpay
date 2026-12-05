"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const merchantNavigation = [
  { href: "/dashboard", label: "总览" },
  { href: "/payment-requests", label: "收款请求" },
  { href: "/transactions", label: "资金流水" },
];

export function MerchantNavigation() {
  const pathname = usePathname();

  return (
    <nav className="merchant-navigation" aria-label="商户导航">
      {merchantNavigation.map(({ href, label }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);

        return (
          <Link
            key={href}
            href={href}
            className="merchant-nav-link"
            aria-current={active ? (pathname === href ? "page" : "location") : undefined}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
