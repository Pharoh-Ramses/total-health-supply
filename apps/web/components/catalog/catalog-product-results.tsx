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
  if (view === "grid") {
    return (
      <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {products.map((product, index) => (
          <li key={product._id} className="min-w-0">
            <ProductCard
              product={product}
              layout="grid"
              priority={index < 6}
              titleAs="h2"
            />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="divide-y divide-border border-y border-border">
      {products.map((product, index) => (
        <ProductCard
          key={product._id}
          product={product}
          layout="row"
          priority={index < 6}
          titleAs="h2"
        />
      ))}
    </div>
  );
}
