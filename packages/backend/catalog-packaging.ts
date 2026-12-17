// Packaging describes the source listing; it does not infer a selling unit.
export function packagingFromDescription(
  description: string | null,
): string | null {
  if (!description) return null;
  for (const row of description.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [
      ...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi),
    ].map((cell) =>
      cell[1]
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;|&#160;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/\s+/g, " ")
        .trim(),
    );
    if (
      /^(packaging( configuration| details)?|package configuration|pack size|unit of (sale|measure)|selling unit)\s*:?$/i.test(
        cells[0] ?? "",
      )
    ) {
      return cells[1]?.slice(0, 180) || null;
    }
  }
  const explicit = description.match(
    /(?:^|\n)\s*(?:Packaging|Pack size|Selling unit|Unit of measure)\s*:\s*([^\n<]+)/i,
  );
  return explicit?.[1].trim().slice(0, 180) || null;
}

const UNIT_NAMES: Record<string, string> = {
  EA: "Each",
  BX: "Box",
  CS: "Case",
  CA: "Case",
  PK: "Pack",
  PKG: "Package",
  BG: "Bag",
  BT: "Bottle",
  BTL: "Bottle",
  CT: "Carton",
  DZ: "Dozen",
  KT: "Kit",
  PR: "Pair",
  RL: "Roll",
  TB: "Tube",
  TR: "Tray",
  VL: "Vial",
};

export const UNIT_CODE_LINE = /^\s*([A-Z]{2,3})\s*\/\s*(\d{1,5})\s*$/;

export function sellingUnitFromCode(text: string): string | null {
  const match = text.trim().toUpperCase().match(UNIT_CODE_LINE);
  if (!match) return null;
  const [, code, rawCount] = match;
  const name = UNIT_NAMES[code!];
  if (!name) return null;
  const count = Number(rawCount);
  if (code === "EA") return count === 1 ? "Each" : `${count} each`;
  if (code === "PR" && count === 1) return "Pair";
  if (code === "DZ" && count === 1) return "Dozen";
  return count === 1 ? name : `${name} of ${count}`;
}

export function sellingUnitFromCodeLine(description: string | null): string | null {
  if (!description) return null;
  const lines = description
    .replace(/<\/(p|li|div|h[1-6])>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .split("\n");
  for (const line of lines) {
    const unit = sellingUnitFromCode(line);
    if (unit) return unit;
  }
  return null;
}

function wholeCount(raw: string): string | null {
  const value = Number(raw.replace(/,/g, ""));
  if (!Number.isSafeInteger(value) || value < 1) return null;
  return value.toLocaleString("en-US");
}

const SKU_UNIT_SUFFIX = /[-\s](EA|CS|CA|BX|PK|BG|BT|CT|DZ|KT|PR|RL|TB|TR|VL)$/;

const CONTAINER_WORDS: Record<string, string> = {
  CS: "case",
  CA: "case",
  BX: "box",
  PK: "pack",
  CT: "carton",
  TR: "tray",
  BG: "bag",
  KT: "kit",
};

const CONFIRMING_WORDS: Record<string, RegExp> = {
  CS: /\b(cases?|cs)\b/i,
  CA: /\b(cases?|ca)\b/i,
  BX: /\b(box|boxes|bx)\b/i,
  PK: /\b(packs?|pk|pkg)\b/i,
  BG: /\bbags?\b/i,
  TB: /\btubes?\b/i,
  BT: /\b(bottles?|btl)\b/i,
  TR: /\btrays?\b/i,
  VL: /\bvials?\b/i,
  KT: /\bkits?\b/i,
  PR: /\bpairs?\b/i,
  RL: /\brolls?\b/i,
  DZ: /\b(dozen|dz)\b/i,
  CT: /\bcartons?\b/i,
};

const COUNT = `(?<![\\d.,])(\\d{1,3}(?:,\\d{3})+|\\d+)(?![\\d.,]\\d)`;
const NOUN = `(?!per\\b)([a-z]+(?:\\s(?!per\\b)[a-z]+)?)`;

function countedUnit(name: string, container: string, text: string): string | null {
  const direct = text.match(
    new RegExp(`^\\s*${container}\\s+of\\s+${COUNT}((?:\\s+[a-z]+)*)\\s*$`, "i"),
  );
  if (direct) {
    const units = wholeCount(direct[1]!);
    return units ? `${name} of ${units}${direct[2]!.toLowerCase()}` : null;
  }
  const counted = text.match(
    new RegExp(
      `(?<!\\bof\\s+)${COUNT}\\s*(?:${NOUN}\\s+)?(?:per|in each|in a|to a|\\/)\\s*${container}\\b`,
      "i",
    ),
  );
  if (!counted) return null;
  const units = wholeCount(counted[1]!);
  if (!units) return null;
  return counted[2] ? `${name} of ${units} ${counted[2].toLowerCase()}` : `${name} of ${units}`;
}

export const UNIT_SUFFIX_CODES = ["EA", "CS", "CA", "BX", "PK"] as const;

export function splitUnitSuffix(sku: string | null | undefined) {
  const match = sku?.trim().match(/^(.*\S)([-\s])(EA|CS|CA|BX|PK|BG|BT|CT|DZ|KT|PR|RL|TB|TR|VL)$/);
  return match ? { base: match[1]!, separator: match[2]!, code: match[3]! } : null;
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function withoutOwnSku(source: string, sku: string) {
  const tokens = [sku, sku.replace(/[^a-z0-9]+/gi, "-"), sku.replace(/[^a-z0-9]+/gi, " ")];
  return tokens.reduce(
    (text, token) => text.replace(new RegExp(escapeRegExp(token), "gi"), " "),
    source,
  );
}

export function sellingUnitFromSku(
  sku: string | null | undefined,
  packaging: string | null | undefined,
  context: Array<string | null | undefined> = [],
  siblingSuffixes: readonly string[] = [],
): string | null {
  const code = sku?.trim().match(SKU_UNIT_SUFFIX)?.[1];
  if (!code) return null;
  const text = packaging ?? "";
  if (code === "EA") {
    const single = text.match(/\bsingle\s+([a-z]+)/i)?.[1];
    const counted =
      single && new RegExp(`\\d\\s*${single}s?\\b`, "i").test(text) ? single : null;
    return counted ? `Single ${counted.toLowerCase()}` : "Each";
  }
  const confirming = CONFIRMING_WORDS[code]!;
  const own = sku!.trim();
  const sources = [text, ...context]
    .filter((value): value is string => Boolean(value))
    .map((source) => withoutOwnSku(source, own));
  const confirmedByText = sources.some((source) =>
    confirming.test(source.replace(/[-_]+/g, " ")),
  );
  const confirmedBySibling = siblingSuffixes.some((suffix) => suffix !== code);
  if (!confirmedByText && !confirmedBySibling) return null;
  const name = UNIT_NAMES[code]!;
  const container = CONTAINER_WORDS[code];
  return (container && countedUnit(name, container, text)) || name;
}

export function verifiedSellingUnit(input: {
  sku: string | null | undefined;
  packaging: string | null | undefined;
  description: string | null | undefined;
  title?: string | null;
  slug?: string | null;
  optionLabel?: string | null;
  siblingSuffixes?: readonly string[];
}): string | null {
  const unit =
    sellingUnitFromSku(
      input.sku,
      input.packaging,
      [input.title, input.slug, input.optionLabel],
      input.siblingSuffixes,
    ) ?? sellingUnitFromCodeLine(input.description ?? null);
  if (unit || input.packaging || splitUnitSuffix(input.sku)) return unit;
  const pack = input.title?.match(/\((Box|Pack|Case|Bag|Carton|Tray) of (\d{1,3}(?:,\d{3})+|\d+)\)\s*$/i);
  if (!pack) return null;
  const count = wholeCount(pack[2]!);
  const name = pack[1]!;
  return count ? `${name[0]!.toUpperCase()}${name.slice(1).toLowerCase()} of ${count}` : null;
}
