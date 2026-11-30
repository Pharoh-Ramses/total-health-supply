import type { CatalogFilterOption } from "@/components/catalog/catalog-filter-link";
import { CatalogFilterSection } from "@/components/catalog/catalog-filter-section";
import {
  buildCatalogUrl,
  isBrowsableFacetSlug,
  toggleCatalogSlug,
  type CatalogParams,
} from "@/lib/catalog-params";
import type { BrandItem, CategoryItem } from "@/lib/catalog/types";

type CatalogFiltersProps = {
  params: CatalogParams;
  categories: CategoryItem[];
  brands: BrandItem[];
  exactCounts: { categories: boolean; brands: boolean };
};

export function CatalogFilters({
  params,
  categories,
  brands,
  exactCounts,
}: CatalogFiltersProps) {
  const departmentOptions = toOptions(
    params,
    "categories",
    categories.filter(
      (item) => isBrowsableFacetSlug(item.slug) || params.categories.includes(item.slug),
    ),
    exactCounts.categories,
  );
  const brandOptions = toOptions(params, "brands", brands, exactCounts.brands);

  return (
    <div className="space-y-7">
      {departmentOptions.length > 0 && (
        <CatalogFilterSection
          title="Department"
          noun="departments"
          options={departmentOptions}
          visibleCount={10}
          clearHref={
            params.categories.length > 0
              ? buildCatalogUrl(params, { categories: [], page: 1, cursor: null })
              : null
          }
        />
      )}
      {brandOptions.length > 0 && (
        <CatalogFilterSection
          title="Brand"
          noun="brands"
          options={brandOptions}
          visibleCount={8}
          clearHref={
            params.brands.length > 0
              ? buildCatalogUrl(params, { brands: [], page: 1, cursor: null })
              : null
          }
        />
      )}
    </div>
  );
}

function toOptions(
  params: CatalogParams,
  key: "categories" | "brands",
  items: Array<{ slug: string; title: string; productCount: number }>,
  showCount: boolean,
): CatalogFilterOption[] {
  return items.map((item) => ({
    href: toggleCatalogSlug(params, key, item.slug),
    label: item.title,
    count: item.productCount,
    showCount,
    active: params[key].includes(item.slug),
  }));
}
