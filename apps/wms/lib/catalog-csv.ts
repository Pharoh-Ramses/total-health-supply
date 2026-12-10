export type SkuStatus = "active" | "draft" | "archived";
export type DistributionClass =
  | "otc"
  | "provider_only"
  | "restricted"
  | "unclassified";

export type CatalogRow = {
  line: number;
  sku: string;
  title: string;
  brand?: string;
  distributionClass?: DistributionClass;
  qbOnHand?: number;
  qboItemId?: string;
  status?: SkuStatus;
};

export type CatalogIssue = {
  line: number;
  message: string;
};

export type CatalogParse =
  | { ok: false; message: string }
  | { ok: true; rows: CatalogRow[]; issues: CatalogIssue[] };

export const CATALOG_CSV_LIMIT = 200;

export const CATALOG_CSV_TEMPLATE = [
  "sku,title,brand,class,qboItemId,status",
  "GLV-NIT-300,Nitrile exam gloves,Example,otc,,draft",
].join("\n");

const HEADER_ALIASES: Record<string, string> = {
  sku: "sku",
  title: "title",
  name: "title",
  brand: "brand",
  class: "class",
  distributionclass: "class",
  distribution_class: "class",
  qbonhand: "qbOnHand",
  qb_on_hand: "qbOnHand",
  quickbooks_on_hand: "qbOnHand",
  qboitemid: "qboItemId",
  qbo_item_id: "qboItemId",
  quickbooks_item_id: "qboItemId",
  status: "status",
};

export function parseCatalogCsv(text: string): CatalogParse {
  const table = parseCsv(text);
  if (table.length === 0) {
    return { ok: false, message: "The file is empty." };
  }

  const header = table[0].map(normalizeHeader);
  const columns = header.map((name) => HEADER_ALIASES[name] ?? "");
  if (!columns.includes("sku") || !columns.includes("title")) {
    return {
      ok: false,
      message: "The header row needs sku and title columns.",
    };
  }

  const body = table.slice(1);
  if (body.length === 0) {
    return { ok: false, message: "The file has a header and no SKU rows." };
  }
  if (body.length > CATALOG_CSV_LIMIT) {
    return {
      ok: false,
      message: `This file has ${body.length} rows. Upload ${CATALOG_CSV_LIMIT} or fewer at a time.`,
    };
  }

  const rows: CatalogRow[] = [];
  const issues: CatalogIssue[] = [];
  const seen = new Set<string>();

  body.forEach((cells, index) => {
    const line = index + 2;
    const value = (key: string) => {
      const column = columns.indexOf(key);
      return column === -1 ? "" : (cells[column] ?? "").trim();
    };

    const sku = value("sku");
    const title = value("title");
    const problems: string[] = [];
    if (!sku) problems.push("SKU is required");
    if (!title) problems.push("Title is required");

    const skuKey = sku.toLowerCase();
    if (sku && seen.has(skuKey)) problems.push("Duplicate SKU in this file");
    if (sku) seen.add(skuKey);

    const distributionClass = parseClass(value("class"));
    if (!distributionClass)
      problems.push(
        "Class must be otc, provider_only, restricted, or unclassified",
      );

    const statusText = value("status");
    const status = parseStatus(statusText);
    if (statusText && !status)
      problems.push("Status must be active, draft, or archived");

    const qbText = value("qbOnHand");
    let qbOnHand: number | undefined;
    if (qbText !== "") {
      const parsed = Number(qbText);
      if (!Number.isFinite(parsed) || parsed < 0) {
        problems.push("QuickBooks on-hand must be a number zero or greater");
      } else {
        qbOnHand = parsed;
      }
    }

    if (problems.length > 0 || !distributionClass) {
      issues.push({ line, message: problems.join(". ") + "." });
      return;
    }

    const brand = value("brand");
    const qboItemId = value("qboItemId");
    rows.push({
      line,
      sku,
      title,
      ...(brand ? { brand } : {}),
      ...(value("class") ? { distributionClass } : {}),
      ...(qbOnHand !== undefined ? { qbOnHand } : {}),
      ...(qboItemId ? { qboItemId } : {}),
      ...(status ? { status } : {}),
    });
  });

  return { ok: true, rows, issues };
}

function normalizeHeader(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

function parseClass(value: string): DistributionClass | null {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (normalized === "" || normalized === "unclassified") return "unclassified";
  if (normalized === "otc") return "otc";
  if (normalized === "provider_only" || normalized === "provider")
    return "provider_only";
  if (normalized === "restricted") return "restricted";
  return null;
}

function parseStatus(value: string): SkuStatus | null {
  if (value === "active" || value === "draft" || value === "archived")
    return value;
  return null;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  const source = text.replace(/^\uFEFF/, "");

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (inQuotes) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
      continue;
    }
    if (char === ",") {
      row.push(cell.trim());
      cell = "";
      continue;
    }
    if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      row.push(cell.trim());
      cell = "";
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
      continue;
    }
    cell += char;
  }

  if (cell !== "" || row.length > 0) {
    row.push(cell.trim());
    if (row.some((value) => value !== "")) rows.push(row);
  }
  return rows;
}
