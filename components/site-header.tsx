"use client";

import { UserButton } from "@clerk/nextjs";

import { AccountStatusBar } from "@/components/account-status-bar";
import { HeaderNav } from "@/components/header-nav";
import { MobileNav } from "@/components/mobile-nav";
import { ProductSearch } from "@/components/product-search";
import { SiteLogo } from "@/components/site-logo";
import type { NavItem } from "@/lib/nav-config";
import { primaryNav } from "@/lib/nav-config";

export function SiteHeader({ items = primaryNav }: { items?: NavItem[] }) {
  return (
    <header className="sticky top-0 z-[var(--z-sticky)] bg-bg/95 backdrop-blur-sm">
      <AccountStatusBar />

      <div className="border-b border-border">
        <div className="mx-auto w-full max-w-7xl px-6 py-3">
          <div className="flex items-center gap-4 lg:gap-6">
            <SiteLogo />

            <nav
              className="hidden flex-1 items-center lg:flex"
              aria-label="Primary"
            >
              <HeaderNav items={items} />
            </nav>

            <div className="hidden min-w-[14rem] flex-1 max-w-sm lg:block xl:max-w-md">
              <ProductSearch variant="header" />
            </div>

            <div className="ml-auto flex items-center gap-2 lg:ml-0">
              <div className="hidden lg:block">
                <UserButton />
              </div>
              <MobileNav items={items} />
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
