"use client";

import { UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode } from "react";

const links = [
  { href: "/", label: "Overview" },
  { href: "/skus", label: "SKUs" },
  { href: "/inventory", label: "Inventory" },
  { href: "/clients", label: "Clients" },
  { href: "/orders", label: "Fulfillment" },
  { href: "/channels", label: "Channel policy" },
];

export function WmsShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-full bg-bg text-ink">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-6 py-4">
          <div>
            <p className="font-display text-xs font-medium uppercase tracking-wide text-primary">
              Warehouse
            </p>
            <p className="font-display text-lg font-semibold">Total Health Supply WMS</p>
          </div>
          <nav className="flex flex-wrap gap-1" aria-label="WMS">
            {links.map((link) => {
              const active =
                link.href === "/"
                  ? pathname === "/"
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
          <div className="ml-auto">
            <UserButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-8">{children}</main>
    </div>
  );
}
