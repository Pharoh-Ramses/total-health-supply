"use client";

import { useEffect, useRef, useState } from "react";

import { AppAnchor } from "@/components/app-anchor";
import { HeaderNav } from "@/components/header-nav";
import { ShopSearchForm } from "@/components/shop-search-form";
import type { NavItem } from "@/lib/nav-config";

export function MobileNav({ items }: { items: NavItem[] }) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(event: MouseEvent) {
      if (
        panelRef.current &&
        event.target instanceof Node &&
        !panelRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  return (
    <div ref={panelRef} className="relative lg:hidden">
      <button
        type="button"
        className="inline-flex size-10 items-center justify-center rounded-md border border-border text-ink-secondary transition-colors hover:bg-surface hover:text-ink"
        aria-expanded={open}
        aria-controls="mobile-nav-panel"
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? <CloseIcon /> : <MenuIcon />}
      </button>

      {open ? (
        <div
          id="mobile-nav-panel"
          className="absolute right-0 top-[calc(100%+8px)] z-[var(--z-dropdown)] w-[min(100vw-3rem,22rem)] overflow-hidden rounded-lg border border-border bg-bg shadow-[var(--shadow-dropdown)]"
        >
          <div className="border-b border-border p-4">
            <ShopSearchForm variant="header" />
          </div>
          <div className="max-h-[min(70dvh,32rem)] overflow-y-auto p-3">
            <HeaderNav
              items={items}
              orientation="vertical"
              onNavigate={() => setOpen(false)}
            />
          </div>
          <div className="flex flex-wrap gap-2 border-t border-border p-4">
            <AppAnchor
              href="/sign-in"
              onClick={() => setOpen(false)}
              className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-surface px-3.5 font-display text-sm font-medium text-ink"
            >
              Sign in
            </AppAnchor>
            <AppAnchor
              href="/sign-up"
              onClick={() => setOpen(false)}
              className="inline-flex h-9 items-center justify-center rounded-md border border-transparent bg-primary px-3.5 font-display text-sm font-medium text-bg"
            >
              Create account
            </AppAnchor>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function MenuIcon() {
  return (
    <svg
      className="size-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden
    >
      <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      className="size-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden
    >
      <path d="m18 6-12 12M6 6l12 12" strokeLinecap="round" />
    </svg>
  );
}
