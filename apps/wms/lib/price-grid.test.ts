import { describe, expect, it } from "vitest";

import { cellView, emptyGrid, parseAmount, priceGrid, type Grid, type GridAction } from "./price-grid";

function run(...actions: GridAction[]): Grid {
  return actions.reduce(priceGrid, emptyGrid);
}

const glove = { key: "sku_glove", sku: "GLV-100", title: "Nitrile gloves" };

describe("parseAmount", () => {
  it("reads typed money and rounds to cents", () => {
    expect(parseAmount(" $1,234.5 ")).toEqual({ ok: true, value: 1234.5 });
    expect(parseAmount("12.345")).toEqual({ ok: true, value: 12.35 });
    expect(parseAmount("1.005")).toEqual({ ok: true, value: 1.01 });
    expect(parseAmount(".5")).toEqual({ ok: true, value: 0.5 });
    expect(parseAmount("0")).toEqual({ ok: true, value: 0 });
  });

  it("reads blank as no amount", () => {
    expect(parseAmount("  ")).toEqual({ ok: true, value: null });
  });

  it("refuses text that is not an amount of zero or more", () => {
    expect(parseAmount("abc")).toMatchObject({ ok: false });
    expect(parseAmount("1.2.3")).toMatchObject({ ok: false });
    expect(parseAmount("-3")).toMatchObject({ ok: false });
  });
});

describe("price grid", () => {
  it("shows the server value until a cell is edited", () => {
    expect(cellView(emptyGrid, "a", "price", "12.00")).toEqual({ text: "12.00", status: "idle", message: null });
    const grid = run({ type: "edit", key: "a", field: "price", text: "11" });
    expect(cellView(grid, "a", "price", "12.00")).toEqual({ text: "11", status: "editing", message: null });
  });

  it("saves valid text, rounded to cents", () => {
    const grid = run(
      { type: "edit", key: "a", field: "price", text: "$9.999" },
      { type: "commit", key: "a", field: "price", saved: 12 },
    );
    expect(cellView(grid, "a", "price", "12.00")).toMatchObject({ text: "$9.999", status: "saving" });
    expect(grid.cells["a:price"]).toMatchObject({ sent: 10 });
  });

  it("keeps invalid text in the cell with the reason", () => {
    const grid = run(
      { type: "edit", key: "a", field: "cost", text: "ten" },
      { type: "commit", key: "a", field: "cost", saved: 4 },
    );
    expect(cellView(grid, "a", "cost", "4.00")).toEqual({
      text: "ten",
      status: "error",
      message: "Enter an amount like 12.50.",
    });
    const fixed = priceGrid(grid, { type: "edit", key: "a", field: "cost", text: "5" });
    expect(cellView(fixed, "a", "cost", "4.00")).toMatchObject({ status: "editing", message: null });
  });

  it("reverts to the server value on Escape", () => {
    const grid = run(
      { type: "edit", key: "a", field: "price", text: "ten" },
      { type: "commit", key: "a", field: "price", saved: 12 },
      { type: "revert", key: "a", field: "price" },
    );
    expect(cellView(grid, "a", "price", "12.00")).toEqual({ text: "12.00", status: "idle", message: null });
  });

  it("sends nothing when the text matches what the server holds", () => {
    const grid = run(
      { type: "edit", key: "a", field: "price", text: "12.0" },
      { type: "commit", key: "a", field: "price", saved: 12 },
    );
    expect(cellView(grid, "a", "price", "12.00").status).toBe("idle");
  });

  it("settles an inferred price retyped as is, since only a staff price counts as saved", () => {
    const grid = run(
      { type: "edit", key: "a", field: "price", text: "12.00" },
      { type: "commit", key: "a", field: "price", saved: null },
    );
    expect(grid.cells["a:price"]).toMatchObject({ status: "saving", sent: 12 });
  });

  it("clears a cost but refuses to blank a staff price", () => {
    const cost = run(
      { type: "edit", key: "a", field: "cost", text: "" },
      { type: "commit", key: "a", field: "cost", saved: 4 },
    );
    expect(cost.cells["a:cost"]).toMatchObject({ status: "saving", sent: null });
    const price = run(
      { type: "edit", key: "a", field: "price", text: "" },
      { type: "commit", key: "a", field: "price", saved: 12 },
    );
    expect(cellView(price, "a", "price", "12.00").status).toBe("error");
  });

  it("shows a refused save as an error and keeps the text", () => {
    const grid = run(
      { type: "edit", key: "a", field: "price", text: "8" },
      { type: "commit", key: "a", field: "price", saved: null },
      { type: "failed", key: "a", field: "price", message: "Acme has no membership." },
    );
    expect(cellView(grid, "a", "price", "12.00")).toEqual({
      text: "8",
      status: "error",
      message: "Acme has no membership.",
    });
  });

  it("ignores a second commit while saving", () => {
    const saving = run(
      { type: "edit", key: "a", field: "price", text: "8" },
      { type: "commit", key: "a", field: "price", saved: null },
    );
    expect(priceGrid(saving, { type: "commit", key: "a", field: "price", saved: null })).toBe(saving);
  });

  it("marks a cell saved once the server holds the sent value", () => {
    const saving = run(
      { type: "edit", key: "a", field: "price", text: "8" },
      { type: "commit", key: "a", field: "price", saved: null },
    );
    const stale = priceGrid(saving, { type: "sync", saved: { a: { price: null, cost: null } } });
    expect(cellView(stale, "a", "price", "12.00").status).toBe("saving");
    const arrived = priceGrid(stale, { type: "sync", saved: { a: { price: 8, cost: null } } });
    expect(cellView(arrived, "a", "price", "8.00")).toEqual({ text: "8.00", status: "saved", message: null });
    const changed = priceGrid(arrived, { type: "sync", saved: { a: { price: null, cost: null } } });
    expect(cellView(changed, "a", "price", "12.00").status).toBe("idle");
  });

  it("focuses the row of a picked SKU that already has a price", () => {
    const grid = run({ type: "pick", row: glove, exists: true });
    expect(grid.drafts).toEqual([]);
    expect(grid.focus).toEqual({ key: glove.key, field: "price" });
  });

  it("adds a draft row for a new SKU, once", () => {
    const grid = run({ type: "pick", row: glove, exists: false }, { type: "pick", row: glove, exists: false });
    expect(grid.drafts).toEqual([glove]);
    expect(grid.focus).toEqual({ key: glove.key, field: "price" });
  });

  it("drops a draft left empty or escaped", () => {
    const picked = run({ type: "pick", row: glove, exists: false });
    expect(priceGrid(picked, { type: "commit", key: glove.key, field: "price", saved: null }).drafts).toEqual([]);
    const cleared = run(
      { type: "pick", row: glove, exists: false },
      { type: "edit", key: glove.key, field: "price", text: "5" },
      { type: "edit", key: glove.key, field: "price", text: " " },
      { type: "commit", key: glove.key, field: "price", saved: null },
    );
    expect(cleared.drafts).toEqual([]);
    const escaped = run(
      { type: "pick", row: glove, exists: false },
      { type: "edit", key: glove.key, field: "price", text: "5" },
      { type: "revert", key: glove.key, field: "price" },
    );
    expect(escaped.drafts).toEqual([]);
    expect(cellView(escaped, glove.key, "price", "").status).toBe("idle");
  });

  it("replaces a draft with the server row once its price is saved", () => {
    const saving = run(
      { type: "pick", row: glove, exists: false },
      { type: "edit", key: glove.key, field: "price", text: "5" },
      { type: "commit", key: glove.key, field: "price", saved: null },
    );
    expect(saving.drafts).toEqual([glove]);
    const arrived = priceGrid(saving, { type: "sync", saved: { [glove.key]: { price: 5, cost: null } } });
    expect(arrived.drafts).toEqual([]);
    expect(cellView(arrived, glove.key, "price", "5.00").status).toBe("saved");
  });
});
