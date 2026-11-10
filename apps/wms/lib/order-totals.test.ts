import { describe, expect, it } from "vitest";

import { totalsRows } from "./order-totals";

const base = {
  lines: 1223.3,
  discount: 0,
  shipping: 0,
  tax: 42.3,
  refunded: 0,
  total: 1265.6,
};

function parts(rows: ReturnType<typeof totalsRows>) {
  return rows
    .filter((row) => row.kind === "part")
    .reduce((sum, row) => sum + row.amount, 0);
}

describe("totalsRows", () => {
  it("adds up to the stored total without empty rows", () => {
    const rows = totalsRows(base);
    expect(rows.map((row) => row.label)).toEqual(["Items", "Tax", "Total"]);
    expect(parts(rows)).toBeCloseTo(base.total, 2);
  });

  it("shows a discount as a note, since line totals already include it", () => {
    const rows = totalsRows({ ...base, discount: 20 });
    expect(rows.find((row) => row.kind === "note")).toEqual({
      label: "Discount, included in items",
      amount: -20,
      kind: "note",
    });
    expect(parts(rows)).toBeCloseTo(base.total, 2);
  });

  it("names any gap to the total as other charges", () => {
    const rows = totalsRows({ ...base, total: 1270.6 });
    expect(
      rows.find((row) => row.label === "Fees and other charges")?.amount,
    ).toBe(5);
  });

  it("subtracts refunds after the total", () => {
    const rows = totalsRows({ ...base, refunded: 65.6 });
    expect(rows.slice(-2)).toEqual([
      { label: "Refunded", amount: -65.6, kind: "part" },
      { label: "Kept after refunds", amount: 1200, kind: "total" },
    ]);
  });
});
