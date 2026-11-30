"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { useCatalogPending } from "@/components/catalog/link-pending-hint";
import {
  buildCatalogUrl,
  CATALOG_SORT_OPTIONS,
  type CatalogParams,
} from "@/lib/catalog-params";
import { cn } from "@/lib/utils";

type CatalogSortSelectProps = {
  params: CatalogParams;
  className?: string;
};

export function CatalogSortSelect({ params, className = "" }: CatalogSortSelectProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  useCatalogPending(pending);

  return (
    <label className={cn("inline-flex items-center gap-2", className)}>
      <span className="sr-only font-display text-sm text-ink-secondary sm:not-sr-only">
        Sort
      </span>
      <span className="relative inline-flex min-w-0 flex-1 sm:flex-none">
        <select
          value={params.sort}
          aria-busy={pending || undefined}
          onChange={(event) => {
            const sort = event.target.value as CatalogParams["sort"];
            startTransition(() => {
              router.push(buildCatalogUrl(params, { sort, page: 1, cursor: null }));
            });
          }}
          className="h-11 w-full min-w-0 appearance-none truncate rounded-md border border-border-input bg-bg pl-3 pr-9 font-display text-sm text-transparent transition-colors forced-colors:text-[CanvasText] hover:border-ink-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:h-10 sm:w-auto sm:text-ink [&>option]:text-ink"
        >
          {CATALOG_SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-3 right-9 flex items-center truncate font-display text-sm text-ink sm:hidden forced-colors:hidden"
        >
          {CATALOG_SORT_OPTIONS.find((option) => option.value === params.sort)?.short}
        </span>
        <svg
          viewBox="0 0 16 16"
          className={cn(
            "pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-ink-secondary",
            pending && "motion-safe:animate-spin",
          )}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          aria-hidden
        >
          {pending ? (
            <path d="M8 2.5a5.5 5.5 0 1 1-5.5 5.5" />
          ) : (
            <path d="M4.5 6.5 8 10l3.5-3.5" />
          )}
        </svg>
      </span>
    </label>
  );
}
