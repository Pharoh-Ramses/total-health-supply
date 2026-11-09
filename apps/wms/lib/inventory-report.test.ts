import type { ComparisonRow, QboItemRef, WmsSkuRef } from "@ths/backend/qbo-comparison";
import { expect, test } from "vitest";

import type { CompleteReport } from "@ths/backend/qbo-collect";

import {
  countGroups,
  filterRows,
  notComparedText,
  qboSourceText,
  rowCells,
  stoppedText,
  summaryText,
  toCsv,
  windowText,
} from "./inventory-report";

function wms(sku: string, extra: Partial<WmsSkuRef> = {}): WmsSkuRef {
  return { sku, title: `Title ${sku}`, status: "active", stock: { kind: "recorded", onHand: 1 }, legacyId: { kind: "unset" }, ...extra };
}

function qbo(id: string, extra: Partial<QboItemRef> = {}): QboItemRef {
  return { id, name: `Item ${id}`, fullName: `Item ${id}`, sku: null, type: "Inventory", itemClass: "stock", active: true, qtyOnHand: 1, ...extra };
}

const rows: ComparisonRow[] = [
  { kind: "equal", key: "a", wms: wms("A"), qbo: qbo("1", { sku: "A" }), skuTextDiffers: false },
  { kind: "equal", key: "b", wms: wms("B", { legacyId: { kind: "not_in_company", id: "77" } }), qbo: qbo("2", { sku: "b" }), skuTextDiffers: true },
  { kind: "differs", key: "c", wms: wms("C"), qbo: qbo("3", { sku: "C", qtyOnHand: -2.5 }), skuTextDiffers: false, difference: "-3.5" },
  { kind: "only_wms", key: "d", wms: wms("D", { stock: { kind: "no_record" } }) },
  { kind: "only_qbo", key: "e", qbo: qbo("5", { sku: "=HYPERLINK(\"x\")", name: "+Gloves", fullName: "+Gloves" }) },
  { kind: "ambiguous", key: "f", wms: [wms("F")], qbo: [qbo("6", { sku: "F" }), qbo("7", { sku: "f" })] },
  { kind: "not_stock", key: "g", wms: null, qbo: qbo("8", { sku: "G", type: "Service", itemClass: "service", qtyOnHand: null }), skuTextDiffers: false },
  { kind: "qbo_no_sku", qbo: qbo("9") },
  { kind: "unmeasured", key: "h", wms: wms("H"), qbo: qbo("10", { sku: "H", qtyOnHand: null }), skuTextDiffers: false, missing: "qbo" },
];

test("the groups count every row once per group, and a flagged match still needs attention", () => {
  const counts = countGroups(rows);
  expect(Object.fromEntries(counts)).toEqual({
    attention: 8,
    differs: 1,
    only_wms: 1,
    only_qbo: 2,
    unmeasured: 1,
    review: 3,
    not_stock: 1,
    equal: 2,
    all: 9,
  });
  expect(filterRows(rows, "attention", "").map((row) => ("key" in row ? row.key : row.qbo.id))).not.toContain("a");
  expect(filterRows(rows, "review", "").map((row) => ("key" in row ? row.key : row.qbo.id))).toEqual(["b", "f", "9"]);
});

test("search matches WMS SKU and title and QuickBooks name, SKU, and ID, ignoring case", () => {
  expect(filterRows(rows, "all", "title c").map((row) => row.kind)).toEqual(["differs"]);
  expect(filterRows(rows, "all", " +GLOVES ").map((row) => row.kind)).toEqual(["only_qbo"]);
  expect(filterRows(rows, "all", "10").map((row) => row.kind)).toEqual(["unmeasured"]);
  expect(filterRows(rows, "differs", "title a")).toEqual([]);
});

test("cells keep missing measurements and exact quantities visible", () => {
  expect(rowCells(rows[3] as ComparisonRow)).toMatchObject({ actualOnHand: "No warehouse stock record", qboItem: "Not in QuickBooks" });
  expect(rowCells(rows[2] as ComparisonRow)).toMatchObject({ qboOnHand: "-2.5", difference: "-3.5" });
  expect(rowCells(rows[8] as ComparisonRow)).toMatchObject({ qboOnHand: "Not reported", notes: ["QuickBooks reported no quantity."] });
  expect(rowCells(rows[1] as ComparisonRow).notes).toEqual([
    'SKU text differs: "B" here, "b" in QuickBooks.',
    "Saved QuickBooks ID 77 is not in this company.",
  ]);
});

test("the CSV neutralizes spreadsheet formulas in text and keeps signed numbers numeric", () => {
  const csv = toCsv(rows);
  const lines = csv.replace(/^﻿/, "").trimEnd().split("\r\n");
  expect(lines[0]).toBe(
    "result,match_key,wms_sku,wms_title,wms_status,actual_on_hand,qbo_item_id,qbo_item,qbo_sku,qbo_type,qbo_active,qbo_on_hand,difference,notes",
  );
  expect(lines).toHaveLength(rows.length + 1);
  const qboOnly = lines[5] ?? "";
  expect(qboOnly).toContain(`"'+Gloves"`);
  expect(qboOnly).toContain(`"'=HYPERLINK(""x"")"`);
  const differs = lines[3] ?? "";
  expect(differs).toContain(`"-2.5"`);
  expect(differs).toContain(`"-3.5"`);
  expect(differs).not.toContain("'-");
});

test("every stopped read says that no rows are shown", () => {
  expect(stoppedText({ kind: "count_mismatch", expected: 2000, seen: 1999 })).toMatch(
    /counted 2000 items at the end of the read, but 1999 were read.*No rows are shown/,
  );
  expect(
    stoppedText({ kind: "provider_failed", stage: "api", failure: "refused", status: 400, faultCode: "4000", intuitTid: "tid-1" }),
  ).toBe("QuickBooks refused the item query (HTTP 400, code 4000). No rows are shown, so unread items are not mistaken for missing ones. Intuit reference: tid-1.");
  expect(stoppedText({ kind: "malformed_response", page: 2 })).toMatch(/^QuickBooks sent item page 3 in a form/);
  expect(stoppedText({ kind: "malformed_response", page: null })).toMatch(/^QuickBooks sent an item count in a form/);
  expect(stoppedText({ kind: "page_too_large", source: "skus", page: 0 })).toMatch(/^Page 1 of WMS SKUs holds a row too large/);
  const stops = [
    { kind: "not_connected" },
    { kind: "reconnect_required", reason: "refresh_expired" },
    { kind: "environment_changed" },
    { kind: "busy" },
    { kind: "connection_changed" },
    { kind: "expired" },
    { kind: "bad_cursor" },
    { kind: "page_limit", source: "qbo", limit: 2000 },
    { kind: "catalog_unavailable", source: "levels" },
    { kind: "unexpected_page", source: "skus", page: 4 },
    { kind: "duplicate_id", source: "qbo", id: "1000" },
    { kind: "duplicate_id", source: "skus", id: "k1" },
  ] as const;
  for (const stop of stops.slice(1)) expect(stoppedText(stop)).toContain("No rows are shown");
  expect(stoppedText(stops[0])).toMatch(/Connect one on the QuickBooks page/);
});

test("a refused save says the previous saved read is unchanged, and a saved report says QuickBooks was not contacted", () => {
  for (const reason of ["duplicate_id", "count_mismatch", "out_of_order", "closed"] as const) {
    expect(stoppedText({ kind: "save_refused", reason })).toMatch(/Nothing was saved, and the previous saved read is unchanged\./);
  }
  expect(stoppedText({ kind: "no_saved_read" })).toMatch(/Press Update from QuickBooks/);
  expect(stoppedText({ kind: "saved_unavailable" })).toContain("No rows are shown");

  const base: CompleteReport = {
    environment: "production",
    realmId: "123",
    companyName: "Clinic",
    startedAt: Date.UTC(2026, 10, 9, 15, 0, 0),
    finishedAt: Date.UTC(2026, 10, 9, 15, 0, 20),
    qboSource: { kind: "saved", finishedAt: Date.UTC(2026, 10, 7, 9, 0, 0) },
    qbo: { items: 1, pages: 1, countAtStart: 1, countAtEnd: 1 },
    wms: { skus: 0, levels: 0, pages: 2, levelsAtQboLocation: 0, levelsAtMissingLocation: 0, orphanLevels: 0 },
    notCompared: [],
    rows: [],
  };
  const savedAt = new Date(Date.UTC(2026, 10, 7, 9, 0, 0)).toLocaleString();
  expect(summaryText(base)).toMatch(/QuickBooks was not contacted/);
  expect(windowText(base)).toContain(`saved read that finished ${savedAt}`);
  expect(qboSourceText(base)).toBe(`Saved ${savedAt}`);
  const fresh: CompleteReport = { ...base, qboSource: { kind: "refresh" } };
  expect(summaryText(fresh)).toMatch(/This read is now the saved QuickBooks read/);
  expect(qboSourceText(fresh)).toBe(`Read and saved ${new Date(fresh.finishedAt).toLocaleString()}`);
});

test("a QuickBooks-location placeholder is never shown as warehouse stock, and the item type is the one QuickBooks sent", () => {
  const placeholder = rowCells({
    kind: "unmeasured",
    key: "p",
    wms: wms("P", { stock: { kind: "qbo_location_only" } }),
    qbo: qbo("20", { sku: "P", qtyOnHand: 40 }),
    skuTextDiffers: false,
    missing: "wms",
  });
  expect(placeholder.actualOnHand).toBe("No warehouse stock record");
  expect(placeholder.notes).toEqual([
    "No warehouse stock record in WMS.",
    "Its only stock row is at the QuickBooks location, which is not warehouse stock.",
  ]);
  expect(rowCells({ kind: "only_wms", key: "u", wms: wms("U", { stock: { kind: "unknown_location" } }) })).toMatchObject({
    actualOnHand: "Unknown",
    notes: ["A stock row points at a location that no longer exists, so actual on-hand is unknown."],
  });
  const group = rowCells({ kind: "not_stock", key: "g", wms: null, qbo: qbo("21", { sku: "G", type: "Group", itemClass: "group", qtyOnHand: null }), skuTextDiffers: false });
  expect(group.notes).toEqual(["QuickBooks type: Group."]);
  const bundle = rowCells({ kind: "not_stock", key: "b", wms: null, qbo: qbo("22", { sku: "B", type: "Bundle", itemClass: "other", qtyOnHand: null }), skuTextDiffers: false });
  expect(bundle.notes).toEqual(["QuickBooks type: Bundle."]);
  const inactive = rowCells({ kind: "not_stock", key: "i", wms: null, qbo: qbo("23", { sku: "I", itemClass: "inactive_inventory", active: false }), skuTextDiffers: false });
  expect(inactive.notes).toEqual(["QuickBooks type: Inventory, inactive."]);
  expect(notComparedText([{ itemClass: "group", count: 2 }, { itemClass: "service", count: 1 }])).toBe("Not compared because they have no SKU and hold no stock: 2 group, 1 service.");
});

test("unmatched QuickBooks items keep their SKU visible in the table", () => {
  expect(rowCells({ kind: "only_qbo", key: "glv-1", qbo: qbo("11", { sku: "GLV-1" }) }).sku).toBe("GLV-1");
  expect(rowCells({ kind: "qbo_no_sku", qbo: qbo("12") }).sku).toBe("No SKU in QuickBooks");
  expect(rowCells({ kind: "ambiguous", key: "gauze", wms: [], qbo: [qbo("13", { sku: "GAUZE" }), qbo("14", { sku: "gauze" })] }).sku).toBe("GAUZE | gauze");
});
