type OrderItem = { sku: string; quantity: number };

export function parseOrderLines(
  input: string,
): { ok: true; items: OrderItem[] } | { ok: false; message: string } {
  const items: OrderItem[] = [];
  for (const [index, line] of input.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;

    const row = `Product line ${index + 1}`;
    const fields = line.split(",");
    if (fields.length !== 2) {
      return {
        ok: false,
        message: `${row} needs exactly one comma between the SKU and quantity.`,
      };
    }
    const [sku, digits] = fields.map((field) => field.trim());
    if (!sku) {
      return { ok: false, message: `${row} needs a SKU before the comma.` };
    }
    const quantity = Number(digits);
    if (!/^\d+$/.test(digits) || quantity < 1) {
      return {
        ok: false,
        message: `${row} needs a whole number above zero for the quantity. Use digits only.`,
      };
    }
    if (!Number.isSafeInteger(quantity)) {
      return { ok: false, message: `${row} has a quantity that is too large.` };
    }
    items.push({ sku, quantity });
  }
  if (!items.length) {
    return { ok: false, message: "Enter at least one product." };
  }
  return { ok: true, items };
}
