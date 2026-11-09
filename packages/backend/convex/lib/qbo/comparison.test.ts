import { expect, test } from "vitest";

import { buildCatalog, compareInventory, exactDifference, exactSum, type CatalogSku } from "./comparison";
import type { QboItem } from "./protocol";

function sku(code: string, stock: CatalogSku["stock"] = { kind: "recorded", onHand: 0 }, extra: Partial<CatalogSku> = {}): CatalogSku {
  return { sku: code, title: `Title ${code}`, status: "active", qboItemId: null, stock, ...extra };
}

function item(id: string, extra: Partial<QboItem> = {}): QboItem {
  return {
    id,
    name: `Item ${id}`,
    fullName: `Item ${id}`,
    sku: null,
    type: "Inventory",
    active: true,
    trackQtyOnHand: true,
    qtyOnHand: 0,
    ...extra,
  };
}

const recorded = (onHand: number): CatalogSku["stock"] => ({ kind: "recorded", onHand });

test("the match key ignores edge whitespace, letter case, and Unicode composition, and flags the raw difference", () => {
  const { rows } = compareInventory(
    [sku("GLV-1", recorded(4)), sku("Café-2", recorded(1)), sku("GLV 3", recorded(1))],
    [
      item("1", { sku: " glv-1 ", qtyOnHand: 4 }),
      item("2", { sku: "café-2", qtyOnHand: 1 }),
      item("3", { sku: "GLV3", qtyOnHand: 1 }),
    ],
  );
  expect(rows.map((row) => row.kind)).toEqual(["equal", "only_wms", "equal", "only_qbo"]);
  expect(rows[0]).toMatchObject({ key: "café-2", skuTextDiffers: true });
  expect(rows[1]).toMatchObject({ key: "glv 3" });
  expect(rows[2]).toMatchObject({ key: "glv-1", skuTextDiffers: true, qbo: { id: "1" } });
  expect(rows[3]).toMatchObject({ key: "glv3" });
});

test("a key held by two SKUs or two items on either side is ambiguous and compares nothing", () => {
  const { rows } = compareInventory(
    [sku("A-1", recorded(1)), sku("a-1", recorded(2)), sku("B-2", recorded(5))],
    [
      item("10", { sku: "A-1", qtyOnHand: 1 }),
      item("11", { sku: "B-2", qtyOnHand: 5 }),
      item("12", { sku: "b-2", active: false, qtyOnHand: 0 }),
    ],
  );
  expect(rows).toEqual([
    {
      kind: "ambiguous",
      key: "a-1",
      wms: [
        expect.objectContaining({ sku: "A-1", legacyId: { kind: "unset" } }),
        expect.objectContaining({ sku: "a-1" }),
      ],
      qbo: [expect.objectContaining({ id: "10" })],
    },
    {
      kind: "ambiguous",
      key: "b-2",
      wms: [expect.objectContaining({ sku: "B-2" })],
      qbo: [expect.objectContaining({ id: "11" }), expect.objectContaining({ id: "12", itemClass: "inactive_inventory" })],
    },
  ]);
});

test("only an active tracked Inventory item is compared; every other kind stays visible", () => {
  const { rows, notCompared } = compareInventory(
    [sku("SVC", recorded(3)), sku("OFF", recorded(3)), sku("UNT", recorded(3)), sku("GRP", recorded(3))],
    [
      item("1", { sku: "SVC", type: "Service", trackQtyOnHand: false, qtyOnHand: 3 }),
      item("2", { sku: "OFF", active: false, qtyOnHand: 3 }),
      item("3", { sku: "UNT", trackQtyOnHand: false, qtyOnHand: 3 }),
      item("4", { sku: "GRP", type: "Group", qtyOnHand: null }),
      item("5", { sku: "NON", type: "NonInventory", qtyOnHand: null }),
      item("6", { sku: "ASM", type: "Assembly", qtyOnHand: 7 }),
      item("7", { type: "Category", qtyOnHand: null }),
      item("8", { type: "Service", qtyOnHand: null }),
      item("9", { type: "Service", qtyOnHand: null }),
      item("20", { type: "Inventory", qtyOnHand: 2 }),
    ],
  );
  const classes = rows.map((row) => [row.kind, "qbo" in row && !Array.isArray(row.qbo) ? row.qbo.itemClass : null, "wms" in row && row.wms !== null]);
  expect(classes).toEqual([
    ["not_stock", "other", false],
    ["not_stock", "group", true],
    ["not_stock", "non_inventory", false],
    ["not_stock", "inactive_inventory", true],
    ["not_stock", "service", true],
    ["not_stock", "untracked_inventory", true],
    ["qbo_no_sku", "stock", false],
  ]);
  expect(notCompared).toEqual([
    { itemClass: "category", count: 1 },
    { itemClass: "service", count: 2 },
  ]);
});

test("a missing measurement on either side is never read as zero", () => {
  const { rows } = compareInventory(
    [sku("Q", recorded(0)), sku("W", { kind: "no_record" }), sku("B", { kind: "no_record" }), sku("Z", recorded(0))],
    [
      item("1", { sku: "Q", qtyOnHand: null }),
      item("2", { sku: "W", qtyOnHand: 0 }),
      item("3", { sku: "B", qtyOnHand: null }),
      item("4", { sku: "Z", qtyOnHand: 0 }),
    ],
  );
  expect(rows.map((row) => [row.kind, row.kind === "unmeasured" ? row.missing : null])).toEqual([
    ["unmeasured", "both"],
    ["unmeasured", "qbo"],
    ["unmeasured", "wms"],
    ["equal", null],
  ]);
});

test("negative and fractional QuickBooks quantities keep their exact difference", () => {
  const { rows } = compareInventory(
    [sku("A", recorded(1.1)), sku("B", recorded(0)), sku("C", recorded(2))],
    [item("1", { sku: "A", qtyOnHand: 2.3 }), item("2", { sku: "B", qtyOnHand: -3 }), item("3", { sku: "C", qtyOnHand: 2.0001 })],
  );
  expect(rows.map((row) => (row.kind === "differs" ? row.difference : row.kind))).toEqual(["1.2", "-3", "0.0001"]);
  expect(exactDifference(1e-7, 0)).toBe("0.0000001");
  expect(exactDifference(0.1, 0.1)).toBe("0");
  expect(exactDifference(1e21, 1)).toBe("999999999999999999999");
  expect(exactSum([0.1, 0.2])).toBe(0.3);
});

test("a saved QuickBooks item ID only raises review flags and never joins a row", () => {
  const { rows } = compareInventory(
    [
      sku("A", recorded(1), { qboItemId: "1" }),
      sku("B", recorded(1), { qboItemId: "1" }),
      sku("C", recorded(1), { qboItemId: "999" }),
    ],
    [item("1", { sku: "A", qtyOnHand: 1 })],
  );
  expect(rows).toEqual([
    expect.objectContaining({ kind: "equal", key: "a", wms: expect.objectContaining({ legacyId: { kind: "agrees" } }) }),
    expect.objectContaining({
      kind: "only_wms",
      key: "b",
      wms: expect.objectContaining({ legacyId: { kind: "other_item", id: "1", name: "Item 1", sku: "A" } }),
    }),
    expect.objectContaining({
      kind: "only_wms",
      key: "c",
      wms: expect.objectContaining({ legacyId: { kind: "not_in_company", id: "999" } }),
    }),
  ]);
});

test("every SKU and every item lands in exactly one place, whatever the input order", () => {
  const skus = Array.from({ length: 60 }, (_, index) => sku(`S-${index % 45}${index >= 45 ? "x" : ""}`, recorded(index)));
  const items = Array.from({ length: 80 }, (_, index) =>
    item(String(index + 1), {
      sku: index % 7 === 0 ? null : `s-${index % 50}`,
      type: index % 5 === 0 ? "Service" : "Inventory",
      qtyOnHand: index % 3 === 0 ? null : index,
    }),
  );
  const first = compareInventory(skus, items);
  const shuffled = compareInventory([...skus].reverse(), [...items].sort((a, b) => (a.id < b.id ? 1 : -1)));
  expect(shuffled).toEqual(first);
  const skuCount = first.rows.reduce((sum, row) => sum + ("wms" in row ? (Array.isArray(row.wms) ? row.wms.length : row.wms === null ? 0 : 1) : 0), 0);
  const itemCount =
    first.rows.reduce((sum, row) => sum + ("qbo" in row ? (Array.isArray(row.qbo) ? row.qbo.length : 1) : 0), 0) +
    first.notCompared.reduce((sum, entry) => sum + entry.count, 0);
  expect(skuCount).toBe(skus.length);
  expect(itemCount).toBe(items.length);
});

test("actual on-hand sums warehouse levels exactly, and a placeholder or unknown location is never a measurement", () => {
  const catalog = buildCatalog(
    [
      { id: "s1", sku: "A", title: "A", status: "active", qboItemId: " 7 " },
      { id: "s2", sku: "B", title: "B", status: "draft", qboItemId: null },
      { id: "s3", sku: "C", title: "C", status: "archived", qboItemId: "" },
      { id: "s4", sku: "D", title: "D", status: "active", qboItemId: null },
      { id: "s5", sku: "E", title: "E", status: "active", qboItemId: null },
    ],
    [
      { skuId: "s1", location: "counted", onHand: 0.1 },
      { skuId: "s1", location: "counted", onHand: 0.2 },
      { skuId: "s3", location: "qbo", onHand: 40 },
      { skuId: "s4", location: "counted", onHand: 3 },
      { skuId: "s4", location: "missing", onHand: 2 },
      { skuId: "s5", location: "qbo", onHand: 9 },
      { skuId: "s5", location: "counted", onHand: -1.5 },
      { skuId: "gone", location: "counted", onHand: 5 },
    ],
  );
  expect(catalog).toEqual({
    skus: [
      { sku: "A", title: "A", status: "active", qboItemId: "7", stock: { kind: "recorded", onHand: 0.3 } },
      { sku: "B", title: "B", status: "draft", qboItemId: null, stock: { kind: "no_record" } },
      { sku: "C", title: "C", status: "archived", qboItemId: null, stock: { kind: "qbo_location_only" } },
      { sku: "D", title: "D", status: "active", qboItemId: null, stock: { kind: "unknown_location" } },
      { sku: "E", title: "E", status: "active", qboItemId: null, stock: { kind: "recorded", onHand: -1.5 } },
    ],
    levelsAtQboLocation: 2,
    levelsAtMissingLocation: 1,
    orphanLevels: 1,
  });
  const { rows } = compareInventory(catalog.skus, [
    item("1", { sku: "C", qtyOnHand: 40 }),
    item("2", { sku: "D", qtyOnHand: 5 }),
  ]);
  expect(rows.filter((row) => row.kind === "unmeasured").map((row) => [row.key, row.missing])).toEqual([
    ["c", "wms"],
    ["d", "wms"],
  ]);
});
