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
    <header className="sticky top-0 z-[var(--z-sticky)] bg-bg/95 backdrop-blur-sm">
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
              <ShopSearchForm variant="header" />
            </div>
            <div className="ml-auto flex items-center gap-2 lg:ml-0">
              <ThemeToggle />
              <AppAnchor
                href="/cart"
                aria-label="Cart"
                className="inline-flex h-10 items-center gap-2 rounded-md border border-border bg-bg px-3 font-display text-sm font-medium text-ink-secondary transition-[background-color,border-color,color] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:border-border-strong hover:bg-surface hover:text-ink"
              >
                <CartIcon />
                <span className="hidden sm:inline">Cart</span>
              </AppAnchor>
              <MobileNav items={navItems} />
            </div>
          </div>
        </div>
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
