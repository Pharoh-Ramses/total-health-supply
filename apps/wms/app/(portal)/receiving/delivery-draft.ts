export const LINE_LIMIT = 200;

export type Match = {
  skuId: string;
  sku: string;
  title: string;
  status: "active" | "draft" | "archived";
  onHand: number;
};

export type DraftLine = {
  key: string;
  sku: string;
  quantity: string;
  unitCost: string;
};

/** Keyed by trimmed SKU. A missing key is still being looked up; null means no product has that SKU. */
export type Lookup = ReadonlyMap<string, Match | null>;

export type Issue =
  | { kind: "checking" }
  | { kind: "no_quantity" }
  | { kind: "unknown_sku" }
  | { kind: "bad_quantity" }
  | { kind: "bad_cost" }
  | { kind: "duplicate"; of: number };

export type ReceiptLine = { sku: string; quantity: number; unitCost?: number };

export type ReviewedLine = {
  line: DraftLine;
  match: Match | null | undefined;
  quantity: number | null;
  unitCost: number | null;
  issues: Issue[];
};

export type Review = {
  lines: ReviewedLine[];
  units: number;
  cost: number;
  uncosted: number;
  pending: number;
  errors: number;
  tooMany: boolean;
  ready: ReceiptLine[] | null;
};

const WAITING: ReadonlySet<Issue["kind"]> = new Set([
  "checking",
  "no_quantity",
]);

export function isError(issue: Issue): boolean {
  return !WAITING.has(issue.kind);
}

export function issueText(issue: Issue, sku: string): string {
  switch (issue.kind) {
    case "checking":
      return "Checking the SKU…";
    case "no_quantity":
      return "Enter the quantity received.";
    case "unknown_sku":
      return `No product has SKU ${sku}.`;
    case "bad_quantity":
      return "Enter a whole number above zero using digits only.";
    case "bad_cost":
      return "Unit cost must be zero or more.";
    case "duplicate":
      return `Also on line ${issue.of}. Combine them into one line.`;
  }
}

function parseQuantity(raw: string): number | "empty" | "bad" {
  const text = raw.trim();
  if (text === "") return "empty";
  if (!/^\d+$/.test(text)) return "bad";
  const value = Number(text);
  return Number.isSafeInteger(value) && value > 0 ? value : "bad";
}

function parseCost(raw: string): number | null | "bad" {
  const text = raw.trim().replace(/^\$/, "");
  if (text === "") return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= 0 ? value : "bad";
}

export function review(lines: DraftLine[], lookup: Lookup): Review {
  const firstLine = new Map<string, number>();
  const reviewed = lines.map((line, index): ReviewedLine => {
    const sku = line.sku.trim();
    const match = lookup.get(sku);
    const quantity = parseQuantity(line.quantity);
    const unitCost = parseCost(line.unitCost);
    const issues: Issue[] = [];
    if (match === undefined) issues.push({ kind: "checking" });
    if (match === null) issues.push({ kind: "unknown_sku" });
    if (quantity === "empty") issues.push({ kind: "no_quantity" });
    if (quantity === "bad") issues.push({ kind: "bad_quantity" });
    if (unitCost === "bad") issues.push({ kind: "bad_cost" });
    const of = firstLine.get(sku);
    if (of === undefined) firstLine.set(sku, index + 1);
    else issues.push({ kind: "duplicate", of });
    return {
      line,
      match,
      quantity: typeof quantity === "number" ? quantity : null,
      unitCost: typeof unitCost === "number" ? unitCost : null,
      issues,
    };
  });
  let units = 0;
  let cost = 0;
  let uncosted = 0;
  for (const row of reviewed) {
    if (row.quantity === null) continue;
    units += row.quantity;
    if (row.unitCost === null) uncosted += 1;
    else cost += row.quantity * row.unitCost;
  }
  const errors = reviewed.filter((row) => row.issues.some(isError)).length;
  const pending = reviewed.filter(
    (row) => row.issues.length > 0 && !row.issues.some(isError),
  ).length;
  const tooMany = lines.length > LINE_LIMIT;
  const ready =
    lines.length > 0 && !tooMany && errors === 0 && pending === 0
      ? reviewed.map((row) => ({
          sku: row.line.sku.trim(),
          quantity: row.quantity as number,
          ...(row.unitCost === null ? {} : { unitCost: row.unitCost }),
        }))
      : null;
  return {
    lines: reviewed,
    units,
    cost,
    uncosted,
    pending,
    errors,
    tooMany,
    ready,
  };
}

export type Pasted =
  | { kind: "lines"; lines: Array<Omit<DraftLine, "key">> }
  | { kind: "error"; message: string };

/** Reads `SKU, quantity, optional unit cost` rows, comma or tab separated, as pasted from a spreadsheet. */
export function readPaste(text: string): Pasted {
  const rows = text
    .split(/\r?\n/)
    .map((row, index) => ({ row, number: index + 1 }))
    .filter(({ row }) => row.trim() !== "");
  const lines: Array<Omit<DraftLine, "key">> = [];
  const wrong: number[] = [];
  for (const [index, { row, number }] of rows.entries()) {
    const fields = row
      .split(row.includes("\t") ? "\t" : ",")
      .map((field) => field.trim());
    if (
      index === 0 &&
      fields[0].toLowerCase() === "sku" &&
      /^(qty|quantity|units|quantity received|received quantity)$/i.test(
        fields[1] ?? "",
      )
    )
      continue;
    if (fields.length > 3 || fields[0] === "") wrong.push(number);
    else
      lines.push({
        sku: fields[0],
        quantity: fields[1] ?? "",
        unitCost: fields[2] ?? "",
      });
  }
  if (wrong.length > 0)
    return {
      kind: "error",
      message: `Line ${wrong.slice(0, 5).join(", ")}${wrong.length > 5 ? "…" : ""} ${wrong.length === 1 ? "needs" : "need"} a SKU, a quantity, and an optional unit cost. Nothing was added.`,
    };
  if (lines.length === 0)
    return { kind: "error", message: "Paste at least one line." };
  return { kind: "lines", lines };
}
