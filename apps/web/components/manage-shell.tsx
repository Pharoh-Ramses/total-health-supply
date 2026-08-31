"use client";

import { UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode } from "react";

const links = [
  { href: "/manage", label: "Overview", exact: true },
  { href: "/manage/listings", label: "Retail listings" },
  { href: "/manage/promotions", label: "Promotions" },
];

export function ManageShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-full bg-bg text-ink">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-6 py-4">
          <div>
            <p className="font-display text-xs font-medium uppercase tracking-wide text-primary">
              THS storefront
            </p>
            <p className="font-display text-lg font-semibold">Merchandising</p>
          </div>
          <nav className="flex flex-wrap gap-1" aria-label="Merchandising">
            {links.map((link) => {
              const active = link.exact
                ? pathname === link.href
                : pathname === link.href || pathname.startsWith(`${link.href}/`);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={[
                    "rounded-md px-3 py-2 font-display text-sm font-medium",
                    active
                      ? "bg-primary-subtle text-primary"
                      : "text-ink-secondary hover:bg-surface hover:text-ink",
                  ].join(" ")}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <Link
              href="/"
              className="font-display text-sm text-ink-secondary hover:text-primary"
            >
              View site
            </Link>
            <UserButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-8">{children}</main>
    </div>
  );
}
