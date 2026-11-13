"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { accountNavigation } from "@/lib/commerce/account-navigation";

export function AccountNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Account" className="flex flex-wrap gap-1 lg:flex-col">
      {accountNavigation.map((link) => {
        const isActive = link.exact
          ? pathname === link.href
          : pathname === link.href || pathname.startsWith(`${link.href}/`);

        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={isActive ? "page" : undefined}
            className={[
              "rounded-md px-3 py-2 font-display text-sm font-medium transition-colors",
              isActive
                ? "bg-primary-subtle text-primary"
                : "text-ink-secondary hover:bg-surface hover:text-ink",
            ].join(" ")}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
