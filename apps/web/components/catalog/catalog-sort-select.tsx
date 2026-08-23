"use client";

import { useRouter } from "next/navigation";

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

  return (
    <label className={cn("inline-flex items-center gap-2", className)}>
      <span className="font-display text-sm text-ink-secondary">Sort by</span>
      <select
        value={params.sort}
        onChange={(event) => {
          router.push(
            buildCatalogUrl(params, {
              sort: event.target.value as CatalogParams["sort"],
              page: 1,
              cursor: null,
            }),
          );
        }}
        className="h-10 min-w-[11rem] rounded-md border border-border bg-bg px-3 font-display text-sm text-ink transition-colors hover:border-border-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        aria-label="Sort products"
      >
        {CATALOG_SORT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
