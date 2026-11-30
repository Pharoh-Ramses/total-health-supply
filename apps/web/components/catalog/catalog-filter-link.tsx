import Link from "next/link";

import { LinkPendingHint } from "@/components/catalog/link-pending-hint";
import { cn } from "@/lib/utils";

export type CatalogFilterOption = {
  href: string;
  label: string;
  count: number;
  showCount: boolean;
  active: boolean;
};

export function CatalogFilterLink({
  href,
  label,
  count,
  showCount,
  active,
}: CatalogFilterOption) {
  return (
    <Link
      href={href}
      className={cn(
        "group flex min-h-11 items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors lg:min-h-8",
        "hover:bg-surface focus-visible:outline-offset-[-2px]",
        active && "bg-primary-subtle/70",
      )}
      aria-current={active ? "true" : undefined}
    >
      <span
        className={cn(
          "flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors",
          active
            ? "border-primary"
            : "border-border-input bg-bg group-hover:border-primary/70",
        )}
        aria-hidden
      >
        {active && <span className="size-2 rounded-full bg-primary" />}
      </span>
      <span
        className={cn(
          "min-w-0 flex-1 font-display text-sm leading-snug",
          active ? "font-medium text-ink" : "text-ink-secondary group-hover:text-ink",
        )}
      >
        {label}
        {active && <span className="sr-only"> (selected, select again to remove)</span>}
      </span>
      <LinkPendingHint className="text-primary" />
      {showCount ? (
        <span className="shrink-0 font-display text-xs tabular-nums text-muted">
          {count.toLocaleString()}
        </span>
      ) : null}
    </Link>
  );
}
