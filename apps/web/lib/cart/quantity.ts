export const MIN_QUANTITY = 1;
export const MAX_QUANTITY = 999;
export const QUANTITY_ERROR = `Enter a whole number from ${MIN_QUANTITY} to ${MAX_QUANTITY}.`;

export function validQuantity(value: number) {
  return (
    Number.isInteger(value) && value >= MIN_QUANTITY && value <= MAX_QUANTITY
  );
}

export function parseQuantity(raw: string): number | null {
  const value = Number(raw);
  return /^\d{1,3}$/.test(raw) && validQuantity(value) ? value : null;
}
