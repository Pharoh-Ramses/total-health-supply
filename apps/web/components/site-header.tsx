"use client";

import { UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { AccountStatusBar } from "@/components/account-status-bar";
import { HeaderNav } from "@/components/header-nav";
import { MobileNav } from "@/components/mobile-nav";
import { ProductSearch } from "@/components/product-search";
import { SiteLogo } from "@/components/site-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import type { NavItem } from "@/lib/nav-config";
import { primaryNav } from "@/lib/nav-config";
import { cn } from "@/lib/utils";

type SiteHeaderProps = {
  items?: NavItem[];
  cartItemCount?: number;
};

export function SiteHeader({
  items = primaryNav,
  cartItemCount = 0,
}: SiteHeaderProps) {
  const navItems = items.filter(
    (item) => !(item.type === "link" && item.href === "/cart"),
  );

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
              <HeaderNav items={navItems} />
            </nav>

            <div className="hidden min-w-[14rem] flex-1 max-w-sm lg:block xl:max-w-md">
              <ProductSearch variant="header" />
            </div>

            <div className="ml-auto flex items-center gap-2 lg:ml-0">
              <ThemeToggle />
              <CartStatusLink itemCount={cartItemCount} />
              <div className="hidden lg:block">
                <UserButton />
              </div>
              <MobileNav items={navItems} />
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

function CartStatusLink({ itemCount }: { itemCount: number }) {
  const [isBumped, setIsBumped] = useState(false);
  const previousCount = useRef(itemCount);

  useEffect(() => {
    if (previousCount.current === itemCount) return;

    previousCount.current = itemCount;
    setIsBumped(true);

    const timeout = window.setTimeout(() => setIsBumped(false), 320);
    return () => window.clearTimeout(timeout);
  }, [itemCount]);

  const displayCount = itemCount > 99 ? "99+" : itemCount.toString();

  return (
    <Link
      href="/cart"
      aria-label={`Cart, ${itemCount} ${itemCount === 1 ? "item" : "items"}`}
      className="inline-flex h-10 items-center gap-2 rounded-md border border-border bg-bg px-3 font-display text-sm font-medium text-ink-secondary transition-[background-color,border-color,color,transform] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:border-border-strong hover:bg-surface hover:text-ink active:scale-[0.98] motion-reduce:transform-none"
    >
      <CartIcon />
      <span className="hidden sm:inline">Cart</span>
      <span
        className={cn(
          "cart-count-badge inline-flex min-w-5 items-center justify-center rounded-full border px-1.5 text-[0.6875rem] leading-5",
          itemCount > 0
            ? "border-primary/20 bg-primary-subtle text-primary"
            : "border-border bg-surface text-muted",
        )}
        data-bump={isBumped ? "true" : "false"}
        aria-hidden="true"
      >
        {displayCount}
      </span>
    </Link>
  );
}

function CartIcon() {
  return (
    <svg
      className="size-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden
    >
      <path
        d="M6.5 7.5h13l-1.4 7.1a2 2 0 0 1-2 1.6H9a2 2 0 0 1-2-1.6L5.8 4.8H3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M9.5 20h.01M16.5 20h.01" strokeLinecap="round" />
    </svg>
  );
}
