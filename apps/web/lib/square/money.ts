/** Convert a USD dollar amount to Square's integer cents. */
export function dollarsToCents(amount: number): number {
  return Math.round(amount * 100);
}

export function centsToDollarString(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function formatMoneyFromCents(cents: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}
