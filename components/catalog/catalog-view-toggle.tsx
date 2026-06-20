import Link from "next/link";
import type { ReactNode } from "react";

import { buildCatalogUrl, type CatalogParams } from "@/lib/catalog-params";
import { cn } from "@/lib/utils";

type CatalogViewToggleProps = {
  params: CatalogParams;
  className?: string;
};

export function CatalogViewToggle({ params, className = "" }: CatalogViewToggleProps) {
  return (
    <div
      className={cn(
        "inline-flex rounded-md border border-border bg-bg p-0.5",
        className,
      )}
      role="group"
      aria-label="Product view"
    >
      <ViewButton
        href={buildCatalogUrl(params, { view: "list" })}
        label="List view"
        active={params.view === "list"}
      >
        <ListIcon />
      </ViewButton>
      <ViewButton
        href={buildCatalogUrl(params, { view: "grid" })}
        label="Grid view"
        active={params.view === "grid"}
      >
        <GridIcon />
      </ViewButton>
    </div>
  );
}

function ViewButton({
  href,
  label,
  active,
  children,
}: {
  href: string;
  label: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex min-h-9 min-w-9 items-center justify-center rounded-[5px] transition-colors",
        active
          ? "bg-primary text-bg"
          : "text-ink-secondary hover:bg-surface hover:text-ink",
      )}
      aria-label={label}
      aria-current={active ? "true" : undefined}
    >
      {children}
    </Link>
  );
}

function ListIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden
    >
      <path d="M2.5 4h11M2.5 8h11M2.5 12h11" strokeLinecap="round" />
    </svg>
  );
}

function GridIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden
    >
      <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="0.75" />
      <rect x="9" y="2.5" width="4.5" height="4.5" rx="0.75" />
      <rect x="2.5" y="9" width="4.5" height="4.5" rx="0.75" />
      <rect x="9" y="9" width="4.5" height="4.5" rx="0.75" />
    </svg>
  );
}
