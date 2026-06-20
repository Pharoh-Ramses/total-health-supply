"use client";

import {
  Show,
  SignInButton,
  SignUpButton,
  UserButton,
} from "@clerk/nextjs";
import Link from "next/link";

import { ProductSearch } from "@/components/product-search";
import { Button } from "@/components/ui/button";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-[var(--z-sticky)] border-b border-border bg-bg/95 backdrop-blur-sm">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-6 py-3 lg:flex-row lg:items-center lg:gap-8 lg:py-4">
        <div className="flex items-center justify-between gap-4 lg:shrink-0">
          <Link href="/" className="group flex items-baseline gap-2">
            <span className="font-display text-lg font-semibold tracking-tight text-ink">
              Total Health
            </span>
            <span className="font-display text-lg font-semibold tracking-tight text-primary">
              Supply
            </span>
          </Link>

          <nav className="flex items-center gap-2 lg:hidden">
            <Show when="signed-in">
              <UserButton />
            </Show>
            <Show when="signed-out">
              <SignInButton mode="redirect">
                <Button variant="ghost" size="sm">
                  Sign in
                </Button>
              </SignInButton>
            </Show>
          </nav>
        </div>

        <div className="flex-1">
          <ProductSearch variant="header" />
        </div>

        <nav className="hidden items-center gap-1 lg:flex">
          <Link
            href="/products"
            className="rounded-md px-3 py-2 font-display text-sm font-medium text-ink-secondary transition-colors hover:bg-surface hover:text-ink"
          >
            Catalog
          </Link>
          <Link
            href="/categories"
            className="rounded-md px-3 py-2 font-display text-sm font-medium text-ink-secondary transition-colors hover:bg-surface hover:text-ink"
          >
            Categories
          </Link>

          <Show when="signed-in">
            <Link
              href="/account"
              className="rounded-md px-3 py-2 font-display text-sm font-medium text-ink-secondary transition-colors hover:bg-surface hover:text-ink"
            >
              Account
            </Link>
            <UserButton />
          </Show>

          <Show when="signed-out">
            <SignInButton mode="redirect">
              <Button variant="ghost" size="sm">
                Sign in
              </Button>
            </SignInButton>
            <SignUpButton mode="redirect">
              <Button size="sm">Create account</Button>
            </SignUpButton>
          </Show>
        </nav>
      </div>
    </header>
  );
}
