"use client";

import { UserButton } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { api } from "@ths/backend/api";

import { ThemeToggle } from "@/components/theme-toggle";
import { WmsLogo } from "@/components/wms-logo";
import {
  WMS_NAV_GROUPS,
  isNavItemActive,
  navBadgesFromTotals,
  type NavBadgeTone,
  type NavBadges,
  type NavItem as NavItemDef,
} from "@/lib/wms-nav";

const BADGE_CLASSES: Record<NavBadgeTone, string> = {
  critical: "bg-danger-subtle text-danger",
  caution: "bg-warning-bg text-warning-ink",
  info: "bg-primary-subtle text-primary",
};

const ACTIVE_BADGE_CLASSES: Record<NavBadgeTone, string> = {
  critical: "bg-danger-subtle text-danger",
  caution: "bg-warning-bg text-warning-ink",
  info: "bg-bg text-primary",
};

export function WmsShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const overview = useQuery(api.overview.totals, {});
  const badges = navBadgesFromTotals(overview);
  const [openPath, setOpenPath] = useState<string | null>(null);
  const menuOpen = openPath === pathname;
  function setMenuOpen(open: boolean) {
    setOpenPath(open ? pathname : null);
  }

  useEffect(() => {
    if (!menuOpen) return;
    const panel = document.getElementById("wms-mobile-nav");
    panel?.querySelector("a")?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpenPath(null);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  return (
    <div className="min-h-dvh bg-bg text-ink lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)] print:block">
      <a
        href="#wms-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-bg focus:px-3 focus:py-2 focus:font-display focus:text-sm focus:font-medium"
      >
        Skip to content
      </a>
      <div className="hidden border-r border-border bg-surface lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col print:hidden">
        <Sidebar pathname={pathname} badges={badges} />
      </div>
      {menuOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden print:hidden">
          <div
            id="wms-mobile-nav"
            className="h-full w-[min(18rem,calc(100vw-3rem))] bg-surface"
            role="dialog"
            aria-modal="true"
            aria-label="THS WMS"
          >
            <Sidebar
              pathname={pathname}
              badges={badges}
              onNavigate={() => setMenuOpen(false)}
            />
          </div>
          <button
            type="button"
            className="flex-1 bg-black/45"
            aria-label="Close menu"
            onClick={() => setMenuOpen(false)}
          />
        </div>
      ) : null}
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-40 flex items-center gap-2 border-b border-border bg-bg p-3 sm:gap-3 sm:px-4 lg:hidden print:hidden">
          <button
            type="button"
            className="inline-flex h-10 items-center rounded-md border border-border bg-bg px-3 font-display text-sm font-medium hover:bg-surface"
            aria-expanded={menuOpen}
            aria-controls="wms-mobile-nav"
            onClick={() => setMenuOpen(true)}
          >
            Menu
          </button>
          <WmsLogo compact />
          <div className="ml-auto flex items-center gap-2">
            <Link
              href="/training"
              className="inline-flex min-h-10 items-center rounded-md bg-primary-subtle px-2 font-display text-sm font-semibold text-primary hover:underline sm:px-3"
            >
              Training
            </Link>
            <ThemeToggle compact />
          </div>
        </header>
        <main
          id="wms-main"
          className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8 print:max-w-none print:px-0 print:py-0"
        >
          {children}
        </main>
      </div>
    </div>
  );
}

function Sidebar({
  pathname,
  badges,
  onNavigate,
}: {
  pathname: string;
  badges: NavBadges;
  onNavigate?: () => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      <div className="px-4 pb-3 pt-5">
        <WmsLogo onNavigate={onNavigate} />
      </div>
      <nav
        aria-label="THS WMS"
        className="wms-scroll flex-1 overflow-y-auto px-3 pb-6"
      >
        {WMS_NAV_GROUPS.map((group) => (
          <div key={group.label ?? "top"} className={group.label ? "mt-4" : ""}>
            {group.label ? (
              <p className="mb-1 px-3 font-display text-[11px] font-semibold uppercase tracking-wider text-muted">
                {group.label}
              </p>
            ) : null}
            <ul className="space-y-0.5">
              {group.items.map((item) => (
                <li key={item.href}>
                  <NavItem
                    item={item}
                    pathname={pathname}
                    count={item.badge ? badges[item.badge.key] : 0}
                    onNavigate={onNavigate}
                  />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-border p-3">
        <Link
          href="/training"
          onClick={onNavigate}
          className="mb-3 flex min-h-11 items-center gap-2.5 rounded-md border border-primary/20 bg-primary-subtle px-3 font-display text-sm font-semibold text-primary hover:border-primary"
        >
          <svg
            className="size-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="m2 9 10-5 10 5-10 5zM6 11v6q6 5 12 0v-6M22 9v7" />
          </svg>
          Training
        </Link>
        <div className="flex items-center px-3 pb-2">
          <UserButton />
        </div>
        <ThemeToggle />
      </div>
    </div>
  );
}

function NavItem({
  item,
  pathname,
  count,
  onNavigate,
}: {
  item: NavItemDef;
  pathname: string;
  count: number;
  onNavigate?: () => void;
}) {
  const active = isNavItemActive(pathname, item);
  const tone = item.badge?.tone;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
      className={[
        "flex min-h-11 items-center justify-between gap-2 rounded-md px-3 font-display text-sm font-medium lg:min-h-9",
        active
          ? "bg-primary-subtle text-primary"
          : "text-ink-secondary hover:bg-bg hover:text-ink",
      ].join(" ")}
    >
      <span className="truncate">{item.label}</span>
      {tone && count > 0 ? (
        <span
          className={[
            "inline-flex min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold leading-none tabular-nums",
            active ? ACTIVE_BADGE_CLASSES[tone] : BADGE_CLASSES[tone],
          ].join(" ")}
        >
          {count.toLocaleString()}
        </span>
      ) : null}
    </Link>
  );
}
