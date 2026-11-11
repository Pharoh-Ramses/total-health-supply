"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/account", label: "Overview", exact: true },
  { href: "/account/practice", label: "Practice" },
  { href: "/account/orders", label: "Orders" },
  { href: "/account/patterns", label: "Patterns" },
  { href: "/account/subscriptions", label: "Subscriptions" },
  { href: "/account/buy-again", label: "Buy again" },
  { href: "/account/memberships", label: "Memberships" },
  { href: "/account/addresses", label: "Addresses" },
  { href: "/account/settings", label: "Profile & security" },
];

export function AccountNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Account" className="flex flex-col gap-1">
      {links.map((link) => {
        const isActive = link.exact
          ? pathname === link.href
          : pathname === link.href || pathname.startsWith(`${link.href}/`);

        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={isActive ? "page" : undefined}
            className={[
              "rounded-md px-3 py-2 font-display text-sm font-medium transition-colors",
              isActive
                ? "bg-primary-subtle text-primary"
                : "text-ink-secondary hover:bg-surface hover:text-ink",
            ].join(" ")}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
