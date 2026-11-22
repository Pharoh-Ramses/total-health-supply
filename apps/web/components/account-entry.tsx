"use client";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { accountEntry, becomeMemberEntry } from "@/lib/nav-config";

export function AccountEntry({ onNavigate }: { onNavigate?: () => void }) {
  const { isLoaded, isSignedIn } = useAuth();
  const state = !isLoaded
    ? "loading"
    : isSignedIn
      ? "signed_in"
      : "signed_out";
  const entry = accountEntry(state);
  const secondaryClassName =
    "inline-flex min-h-11 items-center whitespace-nowrap rounded-md px-3 py-2 font-display text-sm font-medium text-ink-secondary transition-colors hover:bg-surface hover:text-primary";
  const primaryClassName =
    "inline-flex min-h-11 items-center whitespace-nowrap rounded-md bg-primary px-3.5 py-2 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover";
  if (!entry)
    return (
      <span
        aria-busy="true"
        className="inline-flex min-h-11 items-center px-3 font-display text-sm text-muted"
      >
        Account
      </span>
    );
  if (state === "signed_out") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Link href={entry.href} onClick={onNavigate} className={secondaryClassName}>
          {entry.label}
        </Link>
        <Link
          href={becomeMemberEntry.href}
          onClick={onNavigate}
          className={primaryClassName}
        >
          {becomeMemberEntry.label}
        </Link>
      </div>
    );
  }
  return (
    <Link href={entry.href} onClick={onNavigate} className={secondaryClassName}>
      {entry.label}
    </Link>
  );
}
