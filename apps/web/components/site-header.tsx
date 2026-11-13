"use client";

import { UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { HeaderNav } from "@/components/header-nav";
import { AccountEntry } from "@/components/account-entry";
import { MobileNav } from "@/components/mobile-nav";
import { ProductSearch } from "@/components/product-search";
import { SiteLogo } from "@/components/site-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { desktopShopNav, primaryNav } from "@/lib/nav-config";
import { accountBand, isAccountWorkspace, shopFrame } from "@/lib/shop-frame";
import { cn } from "@/lib/utils";

export function SiteHeader({ cartItemCount = 0 }: { cartItemCount?: number }) {
  const pathname = usePathname();
  const account = isAccountWorkspace(pathname);
  return (
    <header className="sticky top-0 z-[var(--z-sticky)] border-b border-border bg-bg/95 backdrop-blur-sm">
      <div
        className={cn(
          account ? accountBand : shopFrame,
          "flex min-w-0 items-center gap-3 py-3 lg:gap-5",
        )}
      >
        <SiteLogo />
        {!account ? (
          <nav aria-label="Shop" className="hidden shrink-0 lg:block">
            <HeaderNav items={desktopShopNav} />
          </nav>
        ) : (
          <span className="hidden border-l border-border pl-5 font-display text-xs font-medium text-muted sm:block">
            Practice workspace
          </span>
        )}
        {!account ? (
          <div className="hidden min-w-0 flex-1 lg:block">
            <ProductSearch />
          </div>
        ) : (
          <div className="hidden flex-1 lg:block" />
        )}
        <div className="ml-auto flex shrink-0 items-center gap-2 lg:ml-0">
          {account ? (
            <Link
              href="/products"
              className="hidden min-h-11 items-center px-2 font-display text-sm font-medium text-ink-secondary hover:text-primary sm:inline-flex"
            >
              Shop catalog
            </Link>
          ) : (
            <nav aria-label="Account" className="hidden lg:block">
              <AccountEntry />
            </nav>
          )}
          <ThemeToggle />
          <CartStatusLink itemCount={cartItemCount} />
          <div className={account ? "block" : "hidden lg:block"}>
            <UserButton />
          </div>
          {!account ? <MobileNav items={primaryNav} /> : null}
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
      className="relative inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-md border border-border bg-bg px-3 font-display text-sm font-medium text-ink-secondary transition-[background-color,border-color,color,transform] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:border-border-strong hover:bg-surface hover:text-ink active:scale-[0.98] motion-reduce:transform-none"
    >
      <CartIcon />
      <span className="hidden sm:inline">Cart</span>
      <span
        className={cn(
          "cart-count-badge absolute right-0 top-0 inline-flex min-w-5 sm:static items-center justify-center rounded-full border px-1.5 text-[0.6875rem] leading-5",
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
