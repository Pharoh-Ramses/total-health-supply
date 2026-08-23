import Link from "next/link";

import { CatalogFilterLink } from "@/components/catalog/catalog-filter-link";
import { CatalogFilterSection } from "@/components/catalog/catalog-filter-section";
import {
  buildCatalogUrl,
  clearCatalogFilters,
  hasActiveCatalogFilters,
  toggleCatalogSlug,
  type CatalogParams,
} from "@/lib/catalog-params";
import type { BrandItem, CategoryItem } from "@/lib/catalog/types";
import type { StockStatus } from "@/lib/catalog/types";

const STOCK_OPTIONS: Array<{ value: StockStatus; label: string }> = [
  { value: "instock", label: "In stock" },
  { value: "onbackorder", label: "On backorder" },
  { value: "outofstock", label: "Out of stock" },
];

type CatalogFiltersProps = {
  params: CatalogParams;
  categories: CategoryItem[];
  brands: BrandItem[];
  className?: string;
};

export function CatalogFilters({
  params,
  categories,
  brands,
  className = "",
}: CatalogFiltersProps) {
  const showClear = hasActiveCatalogFilters(params);

  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-3 border-b border-border pb-4">
        <p className="font-display text-sm font-semibold text-ink">Refine results</p>
        {showClear && (
          <Link
            href={clearCatalogFilters(params)}
            className="font-display text-xs font-medium text-primary hover:text-primary-hover"
          >
            Clear all
          </Link>
        )}
      </div>

      <div className="mt-6 space-y-8">
        {categories.length > 0 && (
          <CatalogFilterSection title="Department">
            {categories.map((category) => (
              <CatalogFilterLink
                key={category._id}
                href={toggleCatalogSlug(params, "categories", category.slug)}
                label={category.title}
                count={category.productCount}
                active={params.categories.includes(category.slug)}
              />
            ))}
          </CatalogFilterSection>
        )}

        {brands.length > 0 && (
          <CatalogFilterSection title="Brand">
            {brands.map((brand) => (
              <CatalogFilterLink
                key={brand._id}
                href={toggleCatalogSlug(params, "brands", brand.slug)}
                label={brand.title}
                count={brand.productCount}
                active={params.brands.includes(brand.slug)}
              />
            ))}
          </CatalogFilterSection>
        )}

        <CatalogFilterSection title="Availability">
          {STOCK_OPTIONS.map((option) => {
            const active = params.stock === option.value;
            return (
              <CatalogFilterLink
                key={option.value}
                href={buildCatalogUrl(params, {
                  stock: active ? null : option.value,
                  page: 1,
                  cursor: null,
                })}
                label={option.label}
                active={active}
              />
            );
          })}
        </CatalogFilterSection>
      </div>
    </div>
  );
}
