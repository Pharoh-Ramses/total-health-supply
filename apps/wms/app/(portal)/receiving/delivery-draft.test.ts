import { describe, expect, it } from "vitest";

import {
  LINE_LIMIT,
  readPaste,
  review,
  type DraftLine,
  type Match,
} from "./delivery-draft";

function product(sku: string): Match {
  return {
    skuId: `id-${sku}`,
    sku,
    title: `Product ${sku}`,
    status: "active",
    onHand: 0,
  };
}

let key = 0;
function line(sku: string, quantity: string, unitCost = ""): DraftLine {
  key += 1;
  return { key: String(key), sku, quantity, unitCost };
}

const known = new Map([
  ["GLV-100", product("GLV-100")],
  ["MSK-200", product("MSK-200")],
]);

describe("review", () => {
  it("turns valid lines into the receive payload with totals", () => {
    const result = review(
      [line("GLV-100", "10", "4.25"), line(" MSK-200 ", "3")],
      known,
    );
    expect(result.ready).toEqual([
      { sku: "GLV-100", quantity: 10, unitCost: 4.25 },
      { sku: "MSK-200", quantity: 3 },
    ]);
    expect(result.units).toBe(13);
    expect(result.cost).toBeCloseTo(42.5);
    expect(result.uncosted).toBe(1);
  });

  it("keeps a zero unit cost as a known free unit", () => {
    const result = review([line("GLV-100", "2", "0")], known);
    expect(result.ready).toEqual([
      { sku: "GLV-100", quantity: 2, unitCost: 0 },
    ]);
    expect(result.uncosted).toBe(0);
  });

  it("blocks an unknown SKU and says which", () => {
    const result = review([line("NOPE-1", "1")], new Map([["NOPE-1", null]]));
    expect(result.ready).toBeNull();
    expect(result.errors).toBe(1);
    expect(result.lines[0].issues).toEqual([{ kind: "unknown_sku" }]);
  });

  it("waits while a SKU is still being looked up", () => {
    const result = review([line("GLV-999", "1")], known);
    expect(result.ready).toBeNull();
    expect(result.pending).toBe(1);
    expect(result.errors).toBe(0);
  });

  it.each(["0", "-2", "1.5", "ten", "1,000", "1e3", "0x10"])(
    "rejects quantity %s",
    (quantity) => {
      const result = review([line("GLV-100", quantity)], known);
      expect(result.lines[0].issues).toEqual([{ kind: "bad_quantity" }]);
      expect(result.ready).toBeNull();
    },
  );

  it("asks for a missing quantity without calling it an error", () => {
    const result = review([line("GLV-100", "")], known);
    expect(result.lines[0].issues).toEqual([{ kind: "no_quantity" }]);
    expect(result.errors).toBe(0);
    expect(result.ready).toBeNull();
  });

  it("rejects a negative unit cost", () => {
    const result = review([line("GLV-100", "1", "-1")], known);
    expect(result.lines[0].issues).toEqual([{ kind: "bad_cost" }]);
  });

  it("flags a repeated SKU against its first line", () => {
    const result = review(
      [line("GLV-100", "1"), line("MSK-200", "1"), line("GLV-100", "2")],
      known,
    );
    expect(result.lines[0].issues).toEqual([]);
    expect(result.lines[2].issues).toEqual([{ kind: "duplicate", of: 1 }]);
    expect(result.ready).toBeNull();
  });

  it("refuses more lines than one delivery can hold", () => {
    const many = Array.from({ length: LINE_LIMIT + 1 }, (_, index) =>
      line(`S-${index}`, "1"),
    );
    const lookup = new Map(many.map((l) => [l.sku, product(l.sku)]));
    const result = review(many, lookup);
    expect(result.tooMany).toBe(true);
    expect(result.ready).toBeNull();
  });

  it("is not ready with no lines", () => {
    expect(review([], known).ready).toBeNull();
  });
});

describe("readPaste", () => {
  it("keeps a product named SKU when the next column is a quantity", () => {
    expect(readPaste("SKU,8\nMSK-200,5")).toEqual({
      kind: "lines",
      lines: [
        { sku: "SKU", quantity: "8", unitCost: "" },
        { sku: "MSK-200", quantity: "5", unitCost: "" },
      ],
    });
  });

  it("rejects an empty first cell instead of moving quantity and cost into the wrong columns", () => {
    expect(readPaste("GLV-100\t2\t4\n\t123\t5").kind).toBe("error");
  });

  it("keeps a formatted quantity in its own cell for review", () => {
    const pasted = readPaste("GLV-100\t1,000");
    expect(pasted).toEqual({
      kind: "lines",
      lines: [{ sku: "GLV-100", quantity: "1,000", unitCost: "" }],
    });
  });

  it("reads comma and tab separated rows and skips a header", () => {
    expect(
      readPaste("sku,quantity,cost\nGLV-100,10,4.25\n\nMSK-200\t3\n"),
    ).toEqual({
      kind: "lines",
      lines: [
        { sku: "GLV-100", quantity: "10", unitCost: "4.25" },
        { sku: "MSK-200", quantity: "3", unitCost: "" },
      ],
    });
  });

  it("adds nothing when a row has too many fields", () => {
    const result = readPaste("GLV-100,1\nMSK-200,1,2,3");
    expect(result.kind).toBe("error");
    if (result.kind === "error") expect(result.message).toMatch(/^Line 2 /);
  });

  it("asks for at least one line", () => {
    expect(readPaste("  \n")).toEqual({
      kind: "error",
      message: "Paste at least one line.",
    });
  });
});
