"use client";

import { Show, SignInButton, SignOutButton, useUser } from "@clerk/nextjs";
import Link from "next/link";

import { ThemeToggle } from "@/components/theme-toggle";

export function AccountStatusBar() {
  const { user } = useUser();

  return (
    <div className="border-b border-border bg-surface/80">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-end gap-3 px-6 py-2">
        <Show when="signed-in">
          <p className="font-display text-xs text-ink-secondary sm:text-sm">
            You are logged in as{" "}
            <span className="font-medium text-ink">
              {user?.fullName ?? user?.primaryEmailAddress?.emailAddress}
            </span>
            <span className="mx-2 text-muted">·</span>
            <Link href="/account/orders" className="font-medium text-primary hover:underline">
              Orders
            </Link>
            <span className="mx-2 text-muted">·</span>
            <Link href="/account" className="font-medium text-primary hover:underline">
              Account
            </Link>
            <span className="mx-2 text-muted">·</span>
            <SignOutButton redirectUrl="/">
              <button
                type="button"
                className="font-medium text-primary hover:underline"
              >
                Log out
              </button>
            </SignOutButton>
          </p>
        </Show>

        <Show when="signed-out">
          <p className="font-display text-xs text-ink-secondary sm:text-sm">
            <SignInButton mode="redirect">
              <button type="button" className="font-medium text-primary hover:underline">
                Sign in
              </button>
            </SignInButton>
            <span className="mx-2 text-muted">·</span>
            <Link href="/sign-up" className="font-medium text-primary hover:underline">
              Create account
            </Link>
          </p>
        </Show>

        <ThemeToggle />
      </div>
    </div>
  );
}
