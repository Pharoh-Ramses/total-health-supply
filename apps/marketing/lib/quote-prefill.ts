import { canonicalQuantity, type QuoteLine } from "@ths/backend/intake";

type Query = Record<string, string | string[] | undefined>;

function first(value: Query[string], limit = 200): string {
  const text = Array.isArray(value) ? value[0] : value;
  return text?.trim().replace(/\s+/gu, " ").slice(0, limit) ?? "";
}

export function quotePrefill(params: Query) {
  const sku = first(params.sku);
  const product = first(params.product);
  const label = [sku, first(params.name) || product].filter(Boolean).join(" · ").slice(0, 200);
  const line: QuoteLine | undefined = label
    ? {
        label,
        quantity: canonicalQuantity(first(params.quantity)) ?? "",
        unit: first(params.unit, 120),
      }
    : undefined;
  return { practiceContext: first(params.practice), line };
}
