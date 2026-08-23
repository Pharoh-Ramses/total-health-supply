import Link from "next/link";

import {
  buildCatalogUrl,
  hasActiveCatalogFilters,
  toggleCatalogSlug,
  type CatalogParams,
} from "@/lib/catalog-params";
import type { BrandItem, CategoryItem } from "@/lib/catalog/types";
import type { StockStatus } from "@/lib/catalog/types";

const STOCK_LABELS: Record<StockStatus, string> = {
  instock: "In stock",
  onbackorder: "On backorder",
  outofstock: "Out of stock",
};

type CatalogActiveFiltersProps = {
  params: CatalogParams;
  categories: CategoryItem[];
  brands: BrandItem[];
};

export function CatalogActiveFilters({
  params,
  categories,
  brands,
}: CatalogActiveFiltersProps) {
  if (!hasActiveCatalogFilters(params)) return null;

  const categoryBySlug = new Map(categories.map((item) => [item.slug, item]));
  const brandBySlug = new Map(brands.map((item) => [item.slug, item]));

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-display text-xs font-medium text-muted">Filters:</span>
      {params.categories.map((slug) => (
        <FilterChip
          key={`category-${slug}`}
          label={categoryBySlug.get(slug)?.title ?? slug}
          href={toggleCatalogSlug(params, "categories", slug)}
        />
      ))}
      {params.brands.map((slug) => (
        <FilterChip
          key={`brand-${slug}`}
          label={brandBySlug.get(slug)?.title ?? slug}
          href={toggleCatalogSlug(params, "brands", slug)}
        />
      ))}
      {params.stock && (
        <FilterChip
          label={STOCK_LABELS[params.stock]}
          href={buildCatalogUrl(params, { stock: null, page: 1, cursor: null })}
        />
      )}
    </div>
  );
}

function FilterChip({ label, href }: { label: string; href: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 font-display text-xs font-medium text-ink transition-colors hover:border-border-strong hover:bg-surface-raised"
    >
      <span>{label}</span>
      <span className="text-muted" aria-hidden>
        ×
      </span>
      <span className="sr-only">Remove {label} filter</span>
    </Link>
  );
}
