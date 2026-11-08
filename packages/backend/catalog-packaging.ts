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
      /^(packaging|pack size|unit of (sale|measure)|selling unit)\s*:?$/i.test(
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
