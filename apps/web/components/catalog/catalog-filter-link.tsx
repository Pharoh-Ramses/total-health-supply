import Link from "next/link";

import { cn } from "@/lib/utils";

export type CatalogFilterOption = {
  href: string;
  label: string;
  count: number;
  active: boolean;
};

export function CatalogFilterLink({
  href,
  label,
  count,
  active,
}: CatalogFilterOption) {
  return (
    <Link
      href={href}
      className={cn(
        "group flex min-h-11 items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors lg:min-h-8",
        "hover:bg-surface focus-visible:outline-offset-[-2px]",
        active && "bg-primary-subtle/60",
      )}
      aria-current={active ? "true" : undefined}
    >
      <span
        className={cn(
          "flex size-4 shrink-0 items-center justify-center rounded-sm border transition-colors",
          active
            ? "border-primary bg-primary text-bg"
            : "border-border-strong bg-bg group-hover:border-primary/50",
        )}
        aria-hidden
      >
        {active && (
          <svg
            viewBox="0 0 12 12"
            className="size-2.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M2 6l3 3 5-6" />
          </svg>
        )}
      </span>
      <span
        className={cn(
          "min-w-0 flex-1 font-display text-sm leading-snug",
          active ? "font-medium text-ink" : "text-ink-secondary group-hover:text-ink",
        )}
      >
        {label}
      </span>
      <span className="shrink-0 font-display text-xs tabular-nums text-muted">
        {count.toLocaleString()}
      </span>
    </Link>
  );
}
