"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { accountNavigation } from "@/lib/commerce/account-navigation";
import { AccountIcon } from "./account-icon";

export function AccountNav() {
  const pathname = usePathname();

  function links(group: string) {
    return accountNavigation
      .filter((link) => link.group === group)
      .map((link) => {
        const isActive = link.exact
          ? pathname === link.href
          : pathname === link.href || pathname.startsWith(`${link.href}/`);

        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={isActive ? "page" : undefined}
            className={[
              "flex min-h-11 shrink-0 items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
              isActive
                ? "bg-primary-subtle text-primary"
                : "text-ink-secondary hover:bg-surface hover:text-ink",
            ].join(" ")}
          >
            <AccountIcon name={link.icon} className="size-[18px] shrink-0" />
            {link.label}
          </Link>
        );
      });
  }

  return (
    <nav aria-label="Account workspace" className="space-y-5 lg:space-y-7">
      <div>
        <p className="mb-2 hidden px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted lg:block">
          Purchasing
        </p>
        <div className="min-w-0 overflow-x-auto lg:overflow-visible">
          <div className="flex w-max gap-1 lg:w-full lg:flex-col">
            {links("Purchasing")}
          </div>
        </div>
      </div>
      <details
        className="group lg:hidden"
        open={accountNavigation.some(
          (link) =>
            link.group !== "Purchasing" &&
            (pathname === link.href || pathname.startsWith(`${link.href}/`)),
        )}
      >
        <summary className="cursor-pointer rounded-md py-2 text-xs font-medium text-ink-secondary">
          Company & personal settings
        </summary>
        <div className="mt-2 grid gap-1 sm:grid-cols-2">
          {links("Company")}
          {links("Personal settings")}
        </div>
      </details>
      {["Company", "Personal settings"].map((group) => (
        <div key={group} className="hidden lg:block">
          <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
            {group}
          </p>
          <div className="flex flex-col gap-1">{links(group)}</div>
        </div>
      ))}
    </nav>
  );
}
