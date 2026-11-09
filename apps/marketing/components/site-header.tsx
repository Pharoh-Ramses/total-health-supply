import { AppAnchor } from "@/components/app-anchor";
import { HeaderNav } from "@/components/header-nav";
import { MobileNav } from "@/components/mobile-nav";
import { ShopSearchForm } from "@/components/shop-search-form";
import { SiteLogo } from "@/components/site-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import type { NavItem } from "@/lib/nav-config";

type SiteHeaderProps = {
  items: NavItem[];
};

export function SiteHeader({ items }: SiteHeaderProps) {
  const navItems = items.filter(
    (item) => !(item.type === "link" && item.href === "/cart"),
  );

  return (
    <header className="sticky top-0 z-[var(--z-sticky)] border-b border-border bg-bg/95 backdrop-blur-sm">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3 py-3">
          <SiteLogo />
          <div className="hidden min-w-0 flex-1 lg:block">
            <ShopSearchForm variant="header" />
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <ThemeToggle />
            <AppAnchor
              href="/cart"
              aria-label="Cart"
              className="inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-md border border-border bg-bg px-3 font-display text-sm font-medium text-ink-secondary transition-[background-color,border-color,color] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:border-border-strong hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
            >
              <CartIcon />
              <span className="hidden sm:inline">Cart</span>
            </AppAnchor>
            <MobileNav items={navItems} />
          </div>
        </div>
        <nav aria-label="Primary" className="hidden min-w-0 border-t border-border lg:block">
          <HeaderNav items={navItems} className="py-1" />
        </nav>
      </div>
    </header>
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
