"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { accountNavigation } from "@/lib/commerce/account-navigation";
import { AccountIcon } from "./account-icon";

type NavLink = (typeof accountNavigation)[number];

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

export function AccountNav() {
  const pathname = usePathname();
  const isActive = (link: NavLink) =>
    link.exact
      ? pathname === link.href
      : pathname === link.href || pathname.startsWith(`${link.href}/`);
  const group = (name: NavLink["group"]) =>
    accountNavigation.filter((link) => link.group === name);
  const activeSetting = accountNavigation.find(
    (link) => link.group !== "Purchasing" && isActive(link),
  );

  function links(name: "Company" | "Personal settings") {
    return group(name).map((link) => {
      const active = isActive(link);
      return (
        <Link
          key={link.href}
          href={link.href}
          aria-current={active ? "page" : undefined}
          className={[
            "flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
            focus,
            active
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
    <nav aria-label="Account workspace" className="space-y-3 lg:space-y-7">
      <div>
        <p className="mb-2 hidden px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted lg:block">
          Purchasing
        </p>
        {/* Phones get a four-up tab bar so every purchasing page stays in view. */}
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-surface p-1 lg:flex lg:flex-col lg:rounded-none lg:bg-transparent lg:p-0">
          {group("Purchasing").map((link) => {
            const active = isActive(link);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={[
                  "flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-0.5 py-1.5 text-center text-[11px] font-medium leading-tight transition-colors",
                  "lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:py-2.5 lg:text-left lg:text-sm",
                  focus,
                  active
                    ? "bg-bg text-primary shadow-sm lg:bg-primary-subtle lg:shadow-none"
                    : "text-ink-secondary hover:bg-bg hover:text-ink lg:hover:bg-surface",
                ].join(" ")}
              >
                <AccountIcon name={link.icon} className="size-[18px] shrink-0" />
                <span className="lg:hidden">{link.short ?? link.label}</span>
                <span className="hidden lg:inline">{link.label}</span>
              </Link>
            );
          })}
        </div>
      </div>
      {/* Starts closed so the page itself leads on phones; the summary names the page it is on. */}
      <details className="group lg:hidden">
        <summary className={`min-h-11 cursor-pointer rounded-md px-1 py-3 text-xs font-medium text-ink-secondary ${focus}`}>
          Company &amp; personal settings
          {activeSetting ? (
            <span className="text-primary"> · {activeSetting.label}</span>
          ) : null}
        </summary>
        <div className="mt-1 grid gap-1 sm:grid-cols-2">
          {links("Company")}
          {links("Personal settings")}
        </div>
      </details>
      {(["Company", "Personal settings"] as const).map((name) => (
        <div key={name} className="hidden lg:block">
          <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
            {name}
          </p>
          <div className="flex flex-col gap-1">{links(name)}</div>
        </div>
      ))}
    </nav>
  );
}
