import Link from "next/link";

import type { CatalogFilterOption } from "@/components/catalog/catalog-filter-link";
import { CatalogFilterSection } from "@/components/catalog/catalog-filter-section";
import {
  clearCatalogFilters,
  hasActiveCatalogFilters,
  toggleCatalogSlug,
  type CatalogParams,
} from "@/lib/catalog-params";
import type { BrandItem, CategoryItem } from "@/lib/catalog/types";

type CatalogFiltersProps = {
  params: CatalogParams;
  categories: CategoryItem[];
  brands: BrandItem[];
};

export function CatalogFilters({
  params,
  categories,
  brands,
}: CatalogFiltersProps) {
  const departmentOptions = toOptions(params, "categories", categories);
  const brandOptions = toOptions(params, "brands", brands);

  return (
    <div className="space-y-7">
      {hasActiveCatalogFilters(params) && (
        <Link
          href={clearCatalogFilters(params)}
          className="flex min-h-11 items-center rounded-md px-2 font-display text-sm font-medium text-primary hover:bg-surface lg:min-h-8"
        >
          Clear filters
        </Link>
      )}
      {departmentOptions.length > 0 && (
        <CatalogFilterSection
          title="Department"
          noun="departments"
          options={departmentOptions}
          visibleCount={12}
        />
      )}
      {brandOptions.length > 0 && (
        <CatalogFilterSection
          title="Brand"
          noun="brands"
          options={brandOptions}
          visibleCount={8}
        />
      )}
    </div>
  );
}

function toOptions(
  params: CatalogParams,
  key: "categories" | "brands",
  items: Array<{ slug: string; title: string; productCount: number }>,
): CatalogFilterOption[] {
  return items.map((item) => ({
    href: toggleCatalogSlug(params, key, item.slug),
    label: item.title,
    count: item.productCount,
    active: params[key].includes(item.slug),
  }));
}
