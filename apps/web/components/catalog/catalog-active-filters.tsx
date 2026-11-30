import Link from "next/link";

import { LinkPendingHint } from "@/components/catalog/link-pending-hint";
import {
  buildCatalogUrl,
  clearCatalogFilters,
  hasActiveCatalogFilters,
  humanizeSlug,
  toggleCatalogSlug,
  type CatalogParams,
} from "@/lib/catalog-params";
import type { BrandItem, CategoryItem, StockStatus } from "@/lib/catalog/types";
import { cn } from "@/lib/utils";

const STOCK_LABELS: Record<StockStatus, string> = {
  instock: "In stock",
  onbackorder: "On backorder",
  outofstock: "Out of stock",
};

type CatalogActiveFiltersProps = {
  params: CatalogParams;
  categories: CategoryItem[];
  brands: BrandItem[];
  className?: string;
};

export function catalogFilterChips(
  params: CatalogParams,
  categories: CategoryItem[],
  brands: BrandItem[],
) {
  const categoryBySlug = new Map(categories.map((item) => [item.slug, item.title]));
  const brandBySlug = new Map(brands.map((item) => [item.slug, item.title]));

  return [
    ...params.categories.map((slug) => ({
      key: `category-${slug}`,
      kind: "Department",
      label: categoryBySlug.get(slug) ?? humanizeSlug(slug),
      href: toggleCatalogSlug(params, "categories", slug),
    })),
    ...params.brands.map((slug) => ({
      key: `brand-${slug}`,
      kind: "Brand",
      label: brandBySlug.get(slug) ?? humanizeSlug(slug),
      href: toggleCatalogSlug(params, "brands", slug),
    })),
    ...(params.stock
      ? [
          {
            key: "stock",
            kind: "Availability",
            label: STOCK_LABELS[params.stock],
            href: buildCatalogUrl(params, { stock: null, page: 1, cursor: null }),
          },
        ]
      : []),
  ];
}

export function CatalogActiveFilters({
  params,
  categories,
  brands,
  className,
}: CatalogActiveFiltersProps) {
  if (!hasActiveCatalogFilters(params)) return null;

  const chips = catalogFilterChips(params, categories, brands);

  return (
    <div
      className={cn("flex flex-wrap items-center gap-2", className)}
      aria-label="Active filters"
      role="group"
    >
      {chips.map((chip) => (
        <Link
          key={chip.key}
          href={chip.href}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-surface py-1 pl-3 pr-2 font-display text-sm text-ink transition-colors hover:border-border-strong hover:bg-surface-raised sm:min-h-9"
        >
          <span className="text-muted">{chip.kind}:</span>
          <span className="font-medium">{chip.label}</span>
          <LinkPendingHint className="text-primary" />
          <svg
            viewBox="0 0 16 16"
            className="size-4 text-muted"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            aria-hidden
          >
            <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
          </svg>
          <span className="sr-only">Remove {chip.kind.toLowerCase()} filter</span>
        </Link>
      ))}
      {chips.length > 1 && (
        <Link
          href={clearCatalogFilters(params)}
          className="inline-flex min-h-10 items-center rounded-md px-2 font-display text-sm font-medium text-primary hover:underline sm:min-h-9"
        >
          Clear all
        </Link>
      )}
    </div>
  );
}
