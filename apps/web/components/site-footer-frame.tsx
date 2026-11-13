"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { accountBand, isAccountWorkspace } from "@/lib/shop-frame";
import { cn } from "@/lib/utils";

export function SiteFooterFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (!isAccountWorkspace(pathname)) return children;
  return (
    <footer
      data-site-chrome
      className="border-t border-border bg-bg py-3 font-display print:hidden"
    >
      <div
        className={cn(
          accountBand,
          "flex flex-wrap items-center justify-between gap-x-5 gap-y-1 text-[11px] text-muted",
        )}
      >
        <p>Total Health Supply · Your practice purchasing workspace</p>
        <Link
          href="/contact"
          className="inline-flex min-h-11 items-center text-primary hover:underline"
        >
          Contact customer care
        </Link>
      </div>
    </footer>
  );
}
