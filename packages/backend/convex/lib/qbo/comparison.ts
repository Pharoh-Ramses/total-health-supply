import type { LevelRow, QboItem, SkuRow } from "./protocol";

export type QboItemClass =
  | "stock"
  | "inactive_inventory"
  | "untracked_inventory"
  | "non_inventory"
  | "service"
  | "category"
  | "group"
  | "other";

export type WmsStock =
  | { kind: "recorded"; onHand: number }
  | { kind: "no_record" }
  | { kind: "qbo_location_only" }
  | { kind: "unknown_location" };

export type LegacyId =
  | { kind: "unset" }
  | { kind: "agrees" }
  | { kind: "other_item"; id: string; name: string; sku: string | null }
  | { kind: "not_in_company"; id: string };

export type WmsSkuRef = { sku: string; title: string; status: SkuRow["status"]; stock: WmsStock; legacyId: LegacyId };

export type QboItemRef = {
  id: string;
  name: string;
  fullName: string;
  sku: string | null;
  type: string;
  itemClass: QboItemClass;
  active: boolean;
  qtyOnHand: number | null;
};

type Pair = { key: string; wms: WmsSkuRef; qbo: QboItemRef; skuTextDiffers: boolean };
export type ComparisonRow =
  | ({ kind: "equal" } & Pair)
  | ({ kind: "differs"; difference: string } & Pair)
  | ({ kind: "unmeasured"; missing: "wms" | "qbo" | "both" } & Pair)
  | { kind: "not_stock"; key: string; wms: WmsSkuRef | null; qbo: QboItemRef; skuTextDiffers: boolean }
  | { kind: "only_wms"; key: string; wms: WmsSkuRef }
  | { kind: "only_qbo"; key: string; qbo: QboItemRef }
  | { kind: "ambiguous"; key: string; wms: WmsSkuRef[]; qbo: QboItemRef[] }
  | { kind: "qbo_no_sku"; qbo: QboItemRef };

export type NotCompared = Array<{ itemClass: QboItemClass; count: number }>;

export type CatalogSku = { sku: string; title: string; status: SkuRow["status"]; qboItemId: string | null; stock: WmsStock };
export type Catalog = {
  skus: CatalogSku[];
  levelsAtQboLocation: number;
  levelsAtMissingLocation: number;
  orphanLevels: number;
};

const TYPE_CLASS: ReadonlyMap<string, QboItemClass> = new Map([
  ["NonInventory", "non_inventory"],
  ["Service", "service"],
  ["Category", "category"],
  ["Group", "group"],
]);

export function classify(item: QboItem): QboItemClass {
  if (item.type !== "Inventory") return TYPE_CLASS.get(item.type) ?? "other";
  if (!item.active) return "inactive_inventory";
  return item.trackQtyOnHand ? "stock" : "untracked_inventory";
}

export function matchKey(raw: string): string {
  return raw.normalize("NFC").trim().toLowerCase();
}

export function buildCatalog(skus: readonly SkuRow[], levels: readonly LevelRow[]): Catalog {
  const known = new Set(skus.map((sku) => sku.id));
  const counted = new Map<string, number[]>();
  const placeholders = new Set<string>();
  const unknownLocation = new Set<string>();
  let levelsAtQboLocation = 0;
  let levelsAtMissingLocation = 0;
  let orphanLevels = 0;
  for (const level of levels) {
    if (!known.has(level.skuId)) {
      orphanLevels += 1;
    } else if (level.location === "qbo") {
      levelsAtQboLocation += 1;
      placeholders.add(level.skuId);
    } else if (level.location === "missing") {
      levelsAtMissingLocation += 1;
      unknownLocation.add(level.skuId);
    } else {
      const values = counted.get(level.skuId) ?? [];
      values.push(level.onHand);
      counted.set(level.skuId, values);
    }
  }
  const stockOf = (id: string): WmsStock => {
    if (unknownLocation.has(id)) return { kind: "unknown_location" };
    const values = counted.get(id);
    if (values !== undefined) return { kind: "recorded", onHand: exactSum(values) };
    return placeholders.has(id) ? { kind: "qbo_location_only" } : { kind: "no_record" };
  };
  return {
    skus: skus.map((sku) => ({
      sku: sku.sku,
      title: sku.title,
      status: sku.status,
      qboItemId: sku.qboItemId?.trim() || null,
      stock: stockOf(sku.id),
    })),
    levelsAtQboLocation,
    levelsAtMissingLocation,
    orphanLevels,
  };
}

export function compareInventory(
  skus: readonly CatalogSku[],
  items: readonly QboItem[],
): { rows: ComparisonRow[]; notCompared: NotCompared } {
  const groups = new Map<string, { skus: CatalogSku[]; items: QboItem[] }>();
  const group = (key: string) => {
    const found = groups.get(key);
    if (found) return found;
    const created: { skus: CatalogSku[]; items: QboItem[] } = { skus: [], items: [] };
    groups.set(key, created);
    return created;
  };
  const byId = new Map(items.map((item) => [item.id, item]));
  const rows: ComparisonRow[] = [];
  const notCompared = new Map<QboItemClass, number>();

  for (const sku of skus) {
    const key = matchKey(sku.sku);
    if (key === "") rows.push({ kind: "only_wms", key, wms: wmsRef(sku, new Set(), byId) });
    else group(key).skus.push(sku);
  }
  for (const item of items) {
    const key = item.sku === null ? "" : matchKey(item.sku);
    if (key !== "") {
      group(key).items.push(item);
      continue;
    }
    const itemClass = classify(item);
    if (itemClass === "stock") rows.push({ kind: "qbo_no_sku", qbo: itemRef(item) });
    else notCompared.set(itemClass, (notCompared.get(itemClass) ?? 0) + 1);
  }
  for (const [key, members] of groups) rows.push(rowFor(key, members, byId));

  rows.sort(byPosition);
  return {
    rows,
    notCompared: [...notCompared].map(([itemClass, count]) => ({ itemClass, count })).sort((a, b) => order(a.itemClass, b.itemClass)),
  };
}

function rowFor(
  key: string,
  members: { skus: CatalogSku[]; items: QboItem[] },
  byId: ReadonlyMap<string, QboItem>,
): ComparisonRow {
  const sku = members.skus[0];
  const item = members.items[0];
  if (members.skus.length > 1 || members.items.length > 1) {
    const ids = new Set(members.items.map((member) => member.id));
    return {
      kind: "ambiguous",
      key,
      wms: [...members.skus].sort((a, b) => order(a.sku, b.sku)).map((member) => wmsRef(member, ids, byId)),
      qbo: [...members.items].sort((a, b) => order(a.id, b.id)).map(itemRef),
    };
  }
  if (item === undefined) {
    if (sku === undefined) throw new Error("comparison group had no members");
    return { kind: "only_wms", key, wms: wmsRef(sku, new Set(), byId) };
  }
  const qbo = itemRef(item);
  if (sku === undefined) {
    return qbo.itemClass === "stock"
      ? { kind: "only_qbo", key, qbo }
      : { kind: "not_stock", key, wms: null, qbo, skuTextDiffers: false };
  }
  const pair = { key, wms: wmsRef(sku, new Set([item.id]), byId), qbo, skuTextDiffers: sku.sku !== item.sku };
  if (qbo.itemClass !== "stock") return { kind: "not_stock", ...pair };
  const qboOnHand = item.qtyOnHand;
  if (sku.stock.kind !== "recorded" || qboOnHand === null) {
    const missing = sku.stock.kind !== "recorded" ? (qboOnHand === null ? "both" : "wms") : "qbo";
    return { kind: "unmeasured", ...pair, missing };
  }
  const difference = exactDifference(qboOnHand, sku.stock.onHand);
  return difference === "0" ? { kind: "equal", ...pair } : { kind: "differs", ...pair, difference };
}

function wmsRef(sku: CatalogSku, rowItemIds: ReadonlySet<string>, byId: ReadonlyMap<string, QboItem>): WmsSkuRef {
  return { sku: sku.sku, title: sku.title, status: sku.status, stock: sku.stock, legacyId: legacyId(sku.qboItemId, rowItemIds, byId) };
}

function legacyId(saved: string | null, rowItemIds: ReadonlySet<string>, byId: ReadonlyMap<string, QboItem>): LegacyId {
  if (saved === null) return { kind: "unset" };
  if (rowItemIds.has(saved)) return { kind: "agrees" };
  const other = byId.get(saved);
  if (other === undefined) return { kind: "not_in_company", id: saved };
  return { kind: "other_item", id: saved, name: other.fullName, sku: other.sku };
}

function itemRef(item: QboItem): QboItemRef {
  return {
    id: item.id,
    name: item.name,
    fullName: item.fullName,
    sku: item.sku,
    type: item.type,
    itemClass: classify(item),
    active: item.active,
    qtyOnHand: item.qtyOnHand,
  };
}

function byPosition(left: ComparisonRow, right: ComparisonRow): number {
  return order(position(left), position(right));
}

function position(row: ComparisonRow): string {
  return row.kind === "qbo_no_sku" ? `\u{10ffff}${row.qbo.id}` : row.key;
}

function order(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

type Decimal = { units: bigint; scale: number };
const ZERO = BigInt(0);
const TEN = BigInt(10);

function toDecimal(value: number): Decimal {
  const text = plainDecimal(value);
  const negative = text.startsWith("-");
  const [whole = "0", fraction = ""] = (negative ? text.slice(1) : text).split(".");
  const units = BigInt(whole + fraction);
  return { units: negative ? -units : units, scale: fraction.length };
}

function plainDecimal(value: number): string {
  if (!Number.isFinite(value)) throw new Error("quantity is not a finite number");
  const text = String(value);
  const exponent = /^(-?)(\d+)(?:\.(\d+))?e([+-]\d+)$/.exec(text);
  if (exponent === null) return text;
  const [, sign = "", whole = "", fraction = "", power = "0"] = exponent;
  const digits = whole + fraction;
  const point = whole.length + Number(power);
  if (point <= 0) return `${sign}0.${"0".repeat(-point)}${digits}`;
  if (point >= digits.length) return `${sign}${digits}${"0".repeat(point - digits.length)}`;
  return `${sign}${digits.slice(0, point)}.${digits.slice(point)}`;
}

function rescale(value: Decimal, scale: number): bigint {
  return value.units * TEN ** BigInt(scale - value.scale);
}

function formatDecimal(units: bigint, scale: number): string {
  const negative = units < ZERO;
  const digits = (negative ? -units : units).toString().padStart(scale + 1, "0");
  const whole = digits.slice(0, digits.length - scale);
  const fraction = digits.slice(digits.length - scale).replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${fraction === "" ? "" : `.${fraction}`}`;
}

export function exactDifference(minuend: number, subtrahend: number): string {
  const left = toDecimal(minuend);
  const right = toDecimal(subtrahend);
  const scale = Math.max(left.scale, right.scale);
  return formatDecimal(rescale(left, scale) - rescale(right, scale), scale);
}

export function exactSum(values: readonly number[]): number {
  const decimals = values.map(toDecimal);
  const scale = Math.max(0, ...decimals.map((value) => value.scale));
  const total = decimals.reduce((sum, value) => sum + rescale(value, scale), ZERO);
  return Number(formatDecimal(total, scale));
}
