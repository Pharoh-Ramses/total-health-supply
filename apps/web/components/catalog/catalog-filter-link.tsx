import Link from "next/link";

import { cn } from "@/lib/utils";

type CatalogFilterLinkProps = {
  href: string;
  label: string;
  count?: number;
  active?: boolean;
};

export function CatalogFilterLink({
  href,
  label,
  count,
  active = false,
}: CatalogFilterLinkProps) {
  return (
    <Link
      href={href}
      className={cn(
        "group flex min-h-11 items-start gap-3 rounded-md px-2 py-2 transition-colors",
        "hover:bg-surface focus-visible:outline-offset-[-2px]",
        active && "bg-primary-subtle/60",
      )}
      aria-current={active ? "true" : undefined}
    >
      <span
        className={cn(
          "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-sm border transition-colors",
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
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "block font-display text-sm leading-snug",
            active ? "font-medium text-ink" : "text-ink-secondary group-hover:text-ink",
          )}
        >
          {label}
        </span>
        {count != null && (
          <span className="mt-0.5 block font-display text-xs text-muted">
            {count.toLocaleString()}
          </span>
        )}
      </span>
    </Link>
  );
}
