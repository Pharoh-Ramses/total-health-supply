export type OrderTotals = {
  lines: number;
  discount: number;
  shipping: number;
  tax: number;
  refunded: number;
  total: number;
};

export type TotalsRow = {
  label: string;
  amount: number;
  kind: "part" | "note" | "total";
};

function cents(amount: number): number {
  return Math.round(amount * 100) / 100;
}

/**
 * The rows that add up to an order's total. WooCommerce line totals are
 * already net of discounts, so the discount is a note rather than a
 * subtraction, and any gap to the stored total shows as other charges.
 */
export function totalsRows(totals: OrderTotals): TotalsRow[] {
  const rows: TotalsRow[] = [
    { label: "Items", amount: totals.lines, kind: "part" },
  ];
  if (totals.discount > 0)
    rows.push({
      label: "Discount, included in items",
      amount: -totals.discount,
      kind: "note",
    });
  if (totals.shipping !== 0)
    rows.push({ label: "Shipping", amount: totals.shipping, kind: "part" });
  if (totals.tax !== 0)
    rows.push({ label: "Tax", amount: totals.tax, kind: "part" });
  const other = cents(
    totals.total - totals.lines - totals.shipping - totals.tax,
  );
  if (other !== 0)
    rows.push({ label: "Fees and other charges", amount: other, kind: "part" });
  rows.push({ label: "Total", amount: totals.total, kind: "total" });
  if (totals.refunded > 0) {
    rows.push({ label: "Refunded", amount: -totals.refunded, kind: "part" });
    rows.push({
      label: "Kept after refunds",
      amount: cents(totals.total - totals.refunded),
      kind: "total",
    });
  }
  return rows;
}
