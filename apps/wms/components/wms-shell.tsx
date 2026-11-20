"use client";

import { UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { ThemeToggle } from "@/components/theme-toggle";
import { WmsLogo } from "@/components/wms-logo";

type NavLink = {
  href: string;
  label: string;
  exact?: boolean;
  also?: string[];
};

const links: NavLink[] = [
  { href: "/", label: "Overview", exact: true },
  { href: "/products", label: "Products" },
  { href: "/inventory", label: "Inventory" },
  { href: "/receiving", label: "Receiving" },
  { href: "/orders", label: "Orders" },
  { href: "/requests", label: "Requests" },
  { href: "/clients", label: "Clients" },
  { href: "/users", label: "Users" },
  {
    href: "/settings",
    label: "Settings",
    also: ["/quickbooks", "/channels", "/intake"],
  },
];

function under(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function isActive(pathname: string, link: NavLink) {
  if (link.exact) return pathname === link.href;
  return (
    under(pathname, link.href) ||
    (link.also ?? []).some((href) => under(pathname, href))
  );
}

export function WmsShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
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
        <Sidebar pathname={pathname} />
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
        <header className="sticky top-0 z-40 flex items-center gap-3 border-b border-border bg-bg px-4 py-3 lg:hidden print:hidden">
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
          <div className="ml-auto">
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
  onNavigate,
}: {
  pathname: string;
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
        <ul>
          {links.map((link) => (
            <li key={link.href}>
              <NavItem
                link={link}
                pathname={pathname}
                onNavigate={onNavigate}
              />
            </li>
          ))}
        </ul>
      </nav>
      <div className="border-t border-border p-3">
        <div className="flex items-center px-3 pb-2">
          <UserButton />
        </div>
        <ThemeToggle />
      </div>
    </div>
  );
}

function NavItem({
  link,
  pathname,
  onNavigate,
}: {
  link: NavLink;
  pathname: string;
  onNavigate?: () => void;
}) {
  const active = isActive(pathname, link);
  return (
    <Link
      href={link.href}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
      className={[
        "flex min-h-11 items-center rounded-md px-3 font-display text-sm font-medium",
        active
          ? "bg-primary-subtle text-primary"
          : "text-ink-secondary hover:bg-bg hover:text-ink",
      ].join(" ")}
    >
      {link.label}
    </Link>
  );
}
