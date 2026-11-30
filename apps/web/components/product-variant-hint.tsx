import {
  formatVariationCountLabel,
  isVariableProduct,
  meaningfulAttributeName,
} from "@/lib/catalog/product-variants";
import type { ProductListItem } from "@/lib/catalog/types";

export function ProductVariantHint({
  product,
  className = "",
}: {
  product: ProductListItem;
  className?: string;
}) {
  if (!isVariableProduct(product)) {
    return null;
  }

  const count = product.variationCount ?? 0;
  const attributeName = meaningfulAttributeName(product.primaryAttributeName);

  return (
    <p
      className={[
        "font-display text-xs text-muted",
        className,
      ].join(" ")}
    >
      {formatVariationCountLabel(count)}
      {attributeName ? ` · ${attributeName}` : ""}
    </p>
  );
}
