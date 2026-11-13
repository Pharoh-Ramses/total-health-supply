"use client";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { accountEntry } from "@/lib/nav-config";

export function AccountEntry({ onNavigate }: { onNavigate?: () => void }) {
  const { isLoaded, isSignedIn } = useAuth();
  const entry = accountEntry(
    !isLoaded ? "loading" : isSignedIn ? "signed_in" : "signed_out",
  );
  const className =
    "inline-flex min-h-11 items-center rounded-md px-3 py-2 font-display text-sm font-medium text-ink-secondary transition-colors hover:bg-surface hover:text-primary";
  if (!entry)
    return (
      <span
        aria-busy="true"
        className="inline-flex min-h-11 items-center px-3 font-display text-sm text-muted"
      >
        Account
      </span>
    );
  return (
    <Link href={entry.href} onClick={onNavigate} className={className}>
      {entry.label}
    </Link>
  );
}
