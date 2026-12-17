import type { ReactNode } from "react";
import { ZoneLink } from "@/components/zone-link";

import { AccountNav } from "@/components/account/account-nav";
import { AccountIcon } from "@/components/account/account-icon";
import type { AccountPortal } from "@/lib/commerce/account";
import { accountBand, accountShellGrid } from "@/lib/shop-frame";
import { cn } from "@/lib/utils";

type AccountShellProps = {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  company?: Pick<
    Extract<AccountPortal, { kind: "client" }>["client"],
    "name" | "membership"
  >;
};

export function AccountShell({
  title,
  description,
  actions,
  children,
  company,
}: AccountShellProps) {
  return (
    <div className="flex-1 bg-surface/60 font-display" data-account-workspace>
      <div className={cn(accountShellGrid, "min-h-[calc(100svh-73px)]")}>
        <aside
          className={cn(
            accountBand,
            "min-w-0 border-b border-border bg-bg py-4 lg:border-b-0 lg:border-r lg:py-8",
          )}
        >
          <div className="lg:sticky lg:top-24">
            <div className="mb-3 flex items-center gap-3 lg:mb-8 lg:items-start">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-primary/15 bg-primary-subtle text-primary lg:size-10">
                <AccountIcon name="practice" className="size-[18px] lg:size-5" />
              </span>
              <div className="min-w-0">
                <p className="hidden text-[10px] font-semibold uppercase tracking-[0.13em] text-muted lg:block">
                  {company ? "Company workspace" : "Personal account"}
                </p>
                <p className="truncate text-sm font-semibold text-ink lg:mt-1 lg:whitespace-normal lg:break-words">
                  {company?.name ?? "Your purchases"}
                </p>
                {company ? (
                  <p className="text-[11px] capitalize text-ink-secondary lg:mt-1">
                    {company.membership} practice
                  </p>
                ) : null}
              </div>
            </div>
            <AccountNav />
            <div className="mt-12 hidden border-t border-border px-3 pt-5 lg:block">
              <p className="text-xs font-semibold text-ink">
                A hand with your supplies?
              </p>
              <p className="mt-2 text-xs leading-5 text-ink-secondary">
                Our team can help with products, pricing, and orders.
              </p>
              <ZoneLink
                href="/contact"
                className="mt-3 inline-flex min-h-11 items-center gap-2 text-xs font-semibold text-primary hover:underline"
              >
                Contact customer care <AccountIcon name="arrow" />
              </ZoneLink>
            </div>
          </div>
        </aside>

        <div className="min-w-0 px-4 py-6 sm:px-7 lg:px-9 lg:py-8 xl:px-10">
          <header className="mb-6 flex flex-wrap items-end justify-between gap-4 lg:mb-7">
            <div className="min-w-0">
              <p className="mb-3 hidden text-xs text-muted lg:block">
                Workspace{" "}
                <span aria-hidden="true" className="mx-2">
                  /
                </span>{" "}
                {title}
              </p>
              <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
                {title}
              </h1>
              {description ? (
                <p className="mt-2 max-w-2xl text-pretty text-sm leading-6 text-ink-secondary">
                  {description}
                </p>
              ) : null}
            </div>
            {actions ? <div className="shrink-0">{actions}</div> : null}
          </header>
          {children}
        </div>
      </div>
    </div>
  );
}
