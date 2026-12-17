"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { AppAnchor } from "@/components/app-anchor";

function subscribe(refresh: () => void) {
  window.addEventListener("pageshow", refresh);
  window.addEventListener("focus", refresh);
  return () => {
    window.removeEventListener("pageshow", refresh);
    window.removeEventListener("focus", refresh);
  };
}

function count() {
  return Number(document.cookie.match(/(?:^|;\s*)ths-cart-count=(\d{1,8})(?:;|$)/)?.[1] ?? 0);
}

export function CartLink({ children }: { children: ReactNode }) {
  const items = useSyncExternalStore(subscribe, count, () => 0);
  return (
    <AppAnchor
      href="/cart"
      aria-label={items ? `Cart, ${items} ${items === 1 ? "item" : "items"}` : "Cart"}
      className="relative inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-md border border-border bg-bg px-3 font-display text-sm font-medium text-ink-secondary hover:border-border-strong hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      {children}
      <span className="hidden sm:inline">Cart</span>
      {items > 0 && (
        <span className="absolute -right-1.5 -top-1.5 rounded-full bg-primary px-1.5 text-xs leading-5 text-bg sm:static">
          {items > 99 ? "99+" : items}
        </span>
      )}
    </AppAnchor>
  );
}
