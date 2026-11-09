import type { CollectStop, CompleteReport } from "@ths/backend/qbo-collect";
import type {
  ComparisonRow,
  NotCompared,
  QboItemClass,
  QboItemRef,
  WmsSkuRef,
  WmsStock,
} from "@ths/backend/qbo-comparison";
import type { ReadSource } from "@ths/backend/qbo-protocol";

export const ROW_GROUPS = [
  { id: "attention", label: "Needs attention", includes: (row: ComparisonRow) => row.kind !== "equal" || needsReview(row) },
  { id: "differs", label: "Different", includes: (row: ComparisonRow) => row.kind === "differs" },
  { id: "only_wms", label: "WMS only", includes: (row: ComparisonRow) => row.kind === "only_wms" },
  { id: "only_qbo", label: "QuickBooks only", includes: (row: ComparisonRow) => row.kind === "only_qbo" || row.kind === "qbo_no_sku" },
  { id: "unmeasured", label: "Not measured", includes: (row: ComparisonRow) => row.kind === "unmeasured" },
  { id: "review", label: "Needs review", includes: needsReview },
  { id: "not_stock", label: "Not stock in QuickBooks", includes: (row: ComparisonRow) => row.kind === "not_stock" },
  { id: "equal", label: "Matching", includes: (row: ComparisonRow) => row.kind === "equal" },
  { id: "all", label: "All", includes: () => true },
] as const satisfies ReadonlyArray<{ id: string; label: string; includes: (row: ComparisonRow) => boolean }>;
export type RowGroup = (typeof ROW_GROUPS)[number]["id"];

const RESULT_LABEL: Record<ComparisonRow["kind"], string> = {
  equal: "Matches",
  differs: "Different",
  unmeasured: "Not measured",
  not_stock: "Not stock in QuickBooks",
  only_wms: "WMS only",
  only_qbo: "QuickBooks only",
  ambiguous: "Duplicate SKU",
  qbo_no_sku: "No SKU in QuickBooks",
};

const CLASS_LABEL: Record<QboItemClass, string> = {
  stock: "Inventory",
  inactive_inventory: "Inactive inventory",
  untracked_inventory: "Inventory without quantity tracking",
  non_inventory: "Non-inventory",
  service: "Service",
  category: "Category",
  group: "Group",
  other: "Other type",
};

const STOCK_TEXT: Record<Exclude<WmsStock["kind"], "recorded">, { cell: string; note: string | null }> = {
  no_record: { cell: "No warehouse stock record", note: null },
  qbo_location_only: {
    cell: "No warehouse stock record",
    note: "Its only stock row is at the QuickBooks location, which is not warehouse stock.",
  },
  unknown_location: {
    cell: "Unknown",
    note: "A stock row points at a location that no longer exists, so actual on-hand is unknown.",
  },
};

const SOURCE_TEXT: Record<ReadSource, string> = { levels: "WMS stock rows", skus: "WMS SKUs", qbo: "QuickBooks items" };
const NO_ROWS = "No rows are shown, so unread items are not mistaken for missing ones.";
const NOT_SAVED = "Nothing was saved, and the previous saved read is unchanged. Press Update from QuickBooks to try again.";

export function countGroups(rows: readonly ComparisonRow[]): ReadonlyMap<RowGroup, number> {
  const counts = new Map<RowGroup, number>(ROW_GROUPS.map((group) => [group.id, 0]));
  for (const row of rows) {
    for (const group of ROW_GROUPS) if (group.includes(row)) counts.set(group.id, (counts.get(group.id) ?? 0) + 1);
  }
  return counts;
}

export function filterRows(rows: readonly ComparisonRow[], group: RowGroup, search: string): ComparisonRow[] {
  const selected = ROW_GROUPS.find((entry) => entry.id === group) ?? ROW_GROUPS[0];
  const needle = search.trim().toLowerCase();
  return rows.filter((row) => selected.includes(row) && (needle === "" || searchText(row).includes(needle)));
}

export function needsReview(row: ComparisonRow): boolean {
  if (row.kind === "ambiguous" || row.kind === "qbo_no_sku") return true;
  if (row.kind === "not_stock" && row.wms !== null) return true;
  if ("skuTextDiffers" in row && row.skuTextDiffers) return true;
  return wmsSkus(row).some((sku) => sku.legacyId.kind === "other_item" || sku.legacyId.kind === "not_in_company");
}

export type RowCells = {
  result: string;
  sku: string;
  title: string;
  actualOnHand: string;
  qboItem: string;
  qboOnHand: string;
  difference: string;
  notes: string[];
};

export function rowCells(row: ComparisonRow): RowCells {
  const skus = wmsSkus(row);
  const items = qboItems(row);
  return {
    result: RESULT_LABEL[row.kind],
    sku: skus.length === 0
      ? items.map((item) => item.sku ?? "No SKU in QuickBooks").join(" | ")
      : skus.map((sku) => sku.sku).join(" | "),
    title: skus.map((sku) => sku.title).join(" | "),
    actualOnHand: skus.map((sku) => (sku.stock.kind === "recorded" ? String(sku.stock.onHand) : STOCK_TEXT[sku.stock.kind].cell)).join(" | "),
    qboItem: items.length === 0 ? "Not in QuickBooks" : items.map((item) => `${item.fullName} (ID ${item.id})`).join(" | "),
    qboOnHand: items.map((item) => (item.qtyOnHand === null ? "Not reported" : String(item.qtyOnHand))).join(" | "),
    difference: row.kind === "differs" ? row.difference : row.kind === "equal" ? "0" : "",
    notes: rowNotes(row, skus, items),
  };
}

function rowNotes(row: ComparisonRow, skus: readonly WmsSkuRef[], items: readonly QboItemRef[]): string[] {
  const notes: string[] = [];
  if (row.kind === "ambiguous") {
    notes.push(`${skus.length} WMS ${plural(skus.length, "SKU")} and ${items.length} QuickBooks ${plural(items.length, "item")} share this SKU. Nothing was compared.`);
  }
  if (row.kind === "unmeasured" && row.missing !== "qbo") notes.push("No warehouse stock record in WMS.");
  if (row.kind === "unmeasured" && row.missing !== "wms") notes.push("QuickBooks reported no quantity.");
  if (row.kind === "qbo_no_sku") notes.push("This tracked item has no SKU in QuickBooks, so it cannot be matched.");
  if ("skuTextDiffers" in row && row.skuTextDiffers && row.wms !== null) {
    notes.push(`SKU text differs: "${row.wms.sku}" here, "${row.qbo.sku ?? ""}" in QuickBooks.`);
  }
  for (const item of items) {
    if (item.itemClass === "inactive_inventory") notes.push("QuickBooks type: Inventory, inactive.");
    else if (item.itemClass === "untracked_inventory") notes.push("QuickBooks type: Inventory, quantity not tracked.");
    else if (item.itemClass !== "stock") notes.push(`QuickBooks type: ${item.type}.`);
  }
  for (const sku of skus) {
    const stockNote = sku.stock.kind === "recorded" ? null : STOCK_TEXT[sku.stock.kind].note;
    if (stockNote !== null) notes.push(stockNote);
    if (sku.status !== "active") notes.push(`${sku.sku} is ${sku.status} in WMS.`);
    if (sku.legacyId.kind === "other_item") {
      notes.push(`Saved QuickBooks ID ${sku.legacyId.id} is ${sku.legacyId.name} in this company.`);
    }
    if (sku.legacyId.kind === "not_in_company") notes.push(`Saved QuickBooks ID ${sku.legacyId.id} is not in this company.`);
  }
  return notes;
}

export function notComparedText(notCompared: NotCompared): string | null {
  if (notCompared.length === 0) return null;
  const parts = notCompared.map((entry) => `${entry.count} ${CLASS_LABEL[entry.itemClass].toLowerCase()}`);
  return `Not compared because they have no SKU and hold no stock: ${parts.join(", ")}.`;
}

export function stoppedText(stop: CollectStop): string {
  switch (stop.kind) {
    case "not_connected":
      return "No QuickBooks company is connected. Connect one on the QuickBooks page.";
    case "reconnect_required":
      return `The saved connection needs a new authorization (${stop.reason.replaceAll("_", " ")}). ${NO_ROWS}`;
    case "environment_changed":
      return `The saved connection belongs to a different Intuit environment than this server. ${NO_ROWS} Connect again on the QuickBooks page.`;
    case "busy":
      return `Another QuickBooks request held the connection too long. ${NO_ROWS} Try again.`;
    case "provider_failed":
      return providerText(stop);
    case "malformed_response":
      return `QuickBooks sent ${stop.page === null ? "an item count" : `item page ${stop.page + 1}`} in a form this app could not read. ${NO_ROWS}`;
    case "connection_changed":
      return `The QuickBooks connection moved to another company or environment during the read. ${NO_ROWS} Read again.`;
    case "expired":
      return `The read ran longer than 20 minutes and expired. ${NO_ROWS} Read again.`;
    case "bad_cursor":
      return `A page request did not belong to this read or this user. ${NO_ROWS} Read again.`;
    case "page_limit":
      return `The read stopped after ${stop.limit} pages of ${SOURCE_TEXT[stop.source]}. ${NO_ROWS}`;
    case "page_too_large":
      return `Page ${stop.page + 1} of ${SOURCE_TEXT[stop.source]} holds a row too large to send. ${NO_ROWS}`;
    case "catalog_unavailable":
      return `Convex could not read a page of ${SOURCE_TEXT[stop.source]}. ${NO_ROWS} Try again.`;
    case "unexpected_page":
      return `Page ${stop.page + 1} of ${SOURCE_TEXT[stop.source]} arrived out of order. ${NO_ROWS} Read again.`;
    case "duplicate_id":
      return stop.source === "qbo"
        ? `QuickBooks returned item ${stop.id} twice. Items probably changed during the read. ${NO_ROWS} Read again.`
        : `The WMS returned SKU record ${stop.id} twice. ${NO_ROWS} Read again.`;
    case "count_mismatch":
      return `QuickBooks counted ${stop.expected} items at the end of the read, but ${stop.seen} were read. Items probably changed during the read. ${NO_ROWS} Read again.`;
    case "no_saved_read":
      return "No saved QuickBooks read for this company yet. Press Update from QuickBooks to read it once and save it.";
    case "saved_unavailable":
      return `The saved QuickBooks read could not be loaded. A newer update may have replaced it while this page was reading. ${NO_ROWS} Reload the page.`;
    case "save_refused":
      return `${SAVE_REFUSAL_TEXT[stop.reason]} ${NOT_SAVED}`;
  }
}

const SAVE_REFUSAL_TEXT: Record<Extract<CollectStop, { kind: "save_refused" }>["reason"], string> = {
  duplicate_id: "QuickBooks returned the same item twice. Items probably changed during the update.",
  count_mismatch:
    "QuickBooks counted a different number of items at the end of the update than it returned. Items probably changed during the update.",
  out_of_order: "A page of the update arrived out of order.",
  closed: "This update was replaced, failed, or ran past 20 minutes before it finished.",
};

export function summaryText(report: CompleteReport): string {
  return report.qboSource.kind === "saved"
    ? "Every saved QuickBooks item and every WMS SKU was read. QuickBooks was not contacted. Nothing was imported or changed in either system."
    : "Every QuickBooks item and every WMS SKU was read, and QuickBooks counted the same number of items when the read finished. This read is now the saved QuickBooks read. Nothing was imported or changed in either system.";
}

function providerText(stop: Extract<CollectStop, { kind: "provider_failed" }>): string {
  const status = stop.status === null ? "no response" : `HTTP ${stop.status}`;
  const code = stop.faultCode === null ? "" : `, code ${stop.faultCode}`;
  const reference = stop.intuitTid === null ? "" : ` Intuit reference: ${stop.intuitTid}.`;
  const what =
    stop.stage === "token"
      ? `Intuit did not renew the connection (${status}${code}).`
      : stop.failure === "refused"
        ? `QuickBooks refused the item query (${status}${code}).`
        : `QuickBooks did not answer while the items were read (${status}).`;
  return `${what} ${NO_ROWS}${reference}`;
}

export function windowText(report: CompleteReport): string {
  const from = new Date(report.startedAt).toLocaleString();
  const to = new Date(report.finishedAt).toLocaleTimeString();
  if (report.qboSource.kind === "saved") {
    const saved = new Date(report.qboSource.finishedAt).toLocaleString();
    return `QuickBooks quantities are from the saved read that finished ${saved}. WMS SKUs and stock were read from ${from} to ${to}, page by page. A WMS change saved during that time may show its old or new value.`;
  }
  return `Read from ${from} to ${to}, page by page in both systems, not at one instant. A change saved in either system during that time may show its old or new value.`;
}

export function qboSourceText(report: CompleteReport): string {
  return report.qboSource.kind === "saved"
    ? `Saved ${new Date(report.qboSource.finishedAt).toLocaleString()}`
    : `Read and saved ${new Date(report.finishedAt).toLocaleString()}`;
}

const CSV_COLUMNS = [
  "result",
  "match_key",
  "wms_sku",
  "wms_title",
  "wms_status",
  "actual_on_hand",
  "qbo_item_id",
  "qbo_item",
  "qbo_sku",
  "qbo_type",
  "qbo_active",
  "qbo_on_hand",
  "difference",
  "notes",
] as const;

export function toCsv(rows: readonly ComparisonRow[]): string {
  const lines = [CSV_COLUMNS.join(",")];
  for (const row of rows) {
    const skus = wmsSkus(row);
    const items = qboItems(row);
    const cells = rowCells(row);
    lines.push(
      [
        text(cells.result),
        text("key" in row ? row.key : ""),
        text(skus.map((sku) => sku.sku).join(" | ")),
        text(cells.title),
        text(skus.map((sku) => sku.status).join(" | ")),
        quantities(skus.map((sku) => (sku.stock.kind === "recorded" ? sku.stock.onHand : null))),
        text(items.map((item) => item.id).join(" | ")),
        text(items.map((item) => item.fullName).join(" | ")),
        text(items.map((item) => item.sku ?? "").join(" | ")),
        text(items.map((item) => item.type).join(" | ")),
        text(items.map((item) => (item.active ? "yes" : "no")).join(" | ")),
        quantities(items.map((item) => item.qtyOnHand)),
        cells.difference === "" ? "" : `"${cells.difference}"`,
        text(cells.notes.join(" ")),
      ].join(","),
    );
  }
  return `﻿${lines.join("\r\n")}\r\n`;
}

export function csvFileName(report: CompleteReport): string {
  const day = new Date(report.finishedAt).toISOString().slice(0, 10);
  return `quickbooks-inventory-${report.environment}-${report.realmId}-${day}.csv`;
}

function quantities(values: ReadonlyArray<number | null>): string {
  if (values.length === 1 && values[0] !== null && values[0] !== undefined) return `"${values[0]}"`;
  return text(values.map((value) => (value === null ? "" : String(value))).join(" | "));
}

function text(value: string): string {
  const guarded = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${guarded.replaceAll('"', '""')}"`;
}

function searchText(row: ComparisonRow): string {
  const parts = [
    "key" in row ? row.key : "",
    ...wmsSkus(row).flatMap((sku) => [sku.sku, sku.title]),
    ...qboItems(row).flatMap((item) => [item.id, item.name, item.fullName, item.sku ?? ""]),
  ];
  return parts.join("\n").toLowerCase();
}

function wmsSkus(row: ComparisonRow): WmsSkuRef[] {
  if (row.kind === "ambiguous") return row.wms;
  if (row.kind === "qbo_no_sku" || row.kind === "only_qbo") return [];
  return row.wms === null ? [] : [row.wms];
}

function qboItems(row: ComparisonRow): QboItemRef[] {
  if (row.kind === "ambiguous") return row.qbo;
  if (row.kind === "only_wms") return [];
  return [row.qbo];
}

function plural(count: number, word: string): string {
  return count === 1 ? word : `${word}s`;
}
