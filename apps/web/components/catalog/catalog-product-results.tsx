import { ProductCard } from "@/components/product-card";
import type { CatalogView } from "@/lib/catalog-params";
import type { ProductListItem } from "@/lib/catalog/types";

type CatalogProductResultsProps = {
  products: ProductListItem[];
  view: CatalogView;
};

export function CatalogProductResults({
  products,
  view,
}: CatalogProductResultsProps) {
  if (products.length === 0) return null;

  if (view === "grid") {
    return (
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] sm:gap-x-5 sm:gap-y-6">
        {products.map((product, index) => (
          <li key={product._id} className="min-w-0">
            <ProductCard
              product={product}
              layout="grid"
              priority={index < 4}
              titleAs="h2"
            />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul className="divide-y divide-border border-y border-border">
      {products.map((product, index) => (
        <li key={product._id}>
          <ProductCard
            product={product}
            layout="row"
            priority={index < 4}
            titleAs="h2"
          />
        </li>
      ))}
    </ul>
  );
}
