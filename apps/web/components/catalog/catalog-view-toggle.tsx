import Link from "next/link";
import type { ReactNode } from "react";

import { LinkPendingHint } from "@/components/catalog/link-pending-hint";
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
        "inline-flex h-11 items-center gap-0.5 rounded-md border border-border-input bg-bg p-[3px] sm:h-10",
        className,
      )}
      role="group"
      aria-label="Product layout"
    >
      <ViewButton
        href={buildCatalogUrl(params, { view: "grid" })}
        label="Grid"
        active={params.view === "grid"}
      >
        <GridIcon />
      </ViewButton>
      <ViewButton
        href={buildCatalogUrl(params, { view: "list" })}
        label="List"
        active={params.view === "list"}
      >
        <ListIcon />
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
      scroll={false}
      className={cn(
        "relative inline-flex h-full w-[2.375rem] items-center justify-center rounded-[7px] transition-colors sm:w-9",
        active
          ? "bg-primary text-bg"
          : "text-ink-secondary hover:bg-surface hover:text-ink",
      )}
      aria-label={`${label} view`}
      aria-current={active ? "true" : undefined}
    >
      {children}
      <LinkPendingHint className="absolute right-0.5 top-0.5 size-2" />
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
