"use client";

import {
  Show,
  SignInButton,
  SignUpButton,
  UserButton,
  useUser,
} from "@clerk/nextjs";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { HeaderNav } from "@/components/header-nav";
import { ProductSearch } from "@/components/product-search";
import { Button } from "@/components/ui/button";
import type { NavItem } from "@/lib/nav-config";

export function MobileNav({ items }: { items: NavItem[] }) {
  const [open, setOpen] = useState(false);
  const { user } = useUser();
  const panelRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(event: MouseEvent) {
      if (
        panelRef.current &&
        !panelRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    }

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  return (
    <div ref={panelRef} className="relative lg:hidden">
      <button
        ref={buttonRef}
        type="button"
        className="inline-flex size-11 items-center justify-center rounded-md border border-border text-ink-secondary transition-colors hover:bg-surface hover:text-ink"
        aria-expanded={open}
        aria-controls="mobile-nav-panel"
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? <CloseIcon /> : <MenuIcon />}
      </button>

      {open && (
        <div
          id="mobile-nav-panel"
          className="absolute right-0 top-[calc(100%+8px)] z-[var(--z-dropdown)] w-[min(100vw-2rem,22rem)] overflow-hidden rounded-lg border border-border bg-bg shadow-[var(--shadow-dropdown)]"
        >
          <div className="border-b border-border p-4">
            <ProductSearch variant="header" />
          </div>

          <div className="max-h-[min(70dvh,32rem)] overflow-y-auto p-3">
            <HeaderNav
              items={items}
              orientation="vertical"
              onNavigate={() => setOpen(false)}
            />
          </div>

          <div className="border-t border-border p-4">
            <Show when="signed-in">
              <p className="font-display text-sm text-ink-secondary">
                Signed in as{" "}
                <span className="font-medium text-ink">
                  {user?.fullName ?? user?.primaryEmailAddress?.emailAddress}
                </span>
              </p>
              <div className="mt-3 flex items-center gap-3">
                <Link
                  href="/account"
                  className="font-display text-sm font-medium text-primary hover:underline"
                  onClick={() => setOpen(false)}
                >
                  Account
                </Link>
                <UserButton />
              </div>
            </Show>

            <Show when="signed-out">
              <div className="flex flex-wrap gap-2">
                <SignInButton mode="redirect">
                  <Button variant="secondary" size="sm">
                    Sign in
                  </Button>
                </SignInButton>
                <SignUpButton mode="redirect">
                  <Button size="sm">Create account</Button>
                </SignUpButton>
              </div>
            </Show>
          </div>
        </div>
      )}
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
