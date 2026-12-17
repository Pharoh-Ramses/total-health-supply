"use client";

import { useEffect, useRef, useState } from "react";

import { AppAnchor } from "@/components/app-anchor";
import { HeaderNav } from "@/components/header-nav";
import { ShopSearchForm } from "@/components/shop-search-form";
import { PRACTICE_SIGNUP, type NavItem } from "@/lib/nav-config";

export function MobileNav({ items }: { items: NavItem[] }) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  function closeMenu(restoreFocus: boolean) {
    setOpen(false);
    if (restoreFocus) buttonRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(event: MouseEvent) {
      if (
        panelRef.current &&
        event.target instanceof Node &&
        !panelRef.current.contains(event.target)
      ) {
        closeMenu(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      closeMenu(true);
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={panelRef} className="relative lg:hidden">
      <button
        ref={buttonRef}
        type="button"
        className="inline-flex size-11 items-center justify-center rounded-md border border-border text-ink-secondary transition-colors hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
        aria-expanded={open}
        aria-controls="mobile-nav-panel"
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => {
          if (open) closeMenu(true);
          else setOpen(true);
        }}
      >
        {open ? <CloseIcon /> : <MenuIcon />}
      </button>

      {open ? (
        <div
          id="mobile-nav-panel"
          className="absolute right-0 top-[calc(100%+8px)] z-[var(--z-dropdown)] w-[min(100vw-3rem,22rem)] max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-lg border border-border bg-bg shadow-[var(--shadow-dropdown)]"
        >
          <div className="border-b border-border p-4">
            <ShopSearchForm variant="menu" />
          </div>
          <div className="p-3">
            <HeaderNav
              items={items}
              orientation="vertical"
              onNavigate={() => closeMenu(false)}
            />
          </div>
          <div className="flex flex-wrap gap-2 border-t border-border p-4">
            <AppAnchor
              href="/sign-in"
              onClick={() => closeMenu(false)}
              className="inline-flex min-h-11 items-center justify-center rounded-md border border-border bg-surface px-3.5 font-display text-sm font-medium text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              Sign in
            </AppAnchor>
            <AppAnchor
              href={PRACTICE_SIGNUP}
              onClick={() => closeMenu(false)}
              className="inline-flex min-h-11 items-center justify-center rounded-md border border-transparent bg-primary px-3.5 font-display text-sm font-medium text-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              Become a member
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
