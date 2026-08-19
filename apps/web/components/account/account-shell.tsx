import type { ReactNode } from "react";

import { AccountNav } from "@/components/account/account-nav";

type AccountShellProps = {
  title: string;
  description?: string;
  children: ReactNode;
};

export function AccountShell({
  title,
  description,
  children,
}: AccountShellProps) {
  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-10 lg:py-12">
      <div className="grid gap-10 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-12">
        <aside className="lg:sticky lg:top-8 lg:self-start">
          <p className="font-display text-xs font-medium uppercase tracking-wide text-muted">
            My account
          </p>
          <div className="mt-4">
            <AccountNav />
          </div>
        </aside>

        <div className="min-w-0">
          <header className="mb-8 border-b border-border pb-6">
            <h1 className="font-display text-3xl font-semibold tracking-tight text-ink">
              {title}
            </h1>
            {description ? (
              <p className="mt-2 max-w-2xl text-pretty text-sm text-ink-secondary">
                {description}
              </p>
            ) : null}
          </header>
          {children}
        </div>
      </div>
    </div>
  );
}
