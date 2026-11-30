"use client";

import { useLinkStatus } from "next/link";
import { useEffect } from "react";

import { cn } from "@/lib/utils";

export function useCatalogPending(pending: boolean) {
  useEffect(() => {
    if (!pending) return;
    const root = document.documentElement;
    root.dataset.catalogPending = "";
    return () => {
      delete root.dataset.catalogPending;
    };
  }, [pending]);
}

export function LinkPendingHint({ className }: { className?: string }) {
  const { pending } = useLinkStatus();
  useCatalogPending(pending);

  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none inline-block size-3 shrink-0 rounded-full border-[1.5px] border-current border-r-transparent opacity-0 transition-opacity duration-[var(--duration-fast)] motion-safe:animate-spin",
        pending && "opacity-70",
        className,
      )}
    />
  );
}
