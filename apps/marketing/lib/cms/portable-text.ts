import { stegaClean } from "next-sanity";

type Span = {
  _type?: string;
  text?: string;
  marks?: string[];
};

type Block = {
  _type?: string;
  style?: string;
  listItem?: string;
  children?: Span[];
  alt?: string;
};

export function flattenPortableText(value: unknown): string {
  if (!Array.isArray(value)) return "";
  const parts: string[] = [];
  for (const block of value) {
    if (!block || typeof block !== "object") continue;
    const entry = block as Block;
    if (entry._type === "image") {
      const alt = typeof entry.alt === "string" ? entry.alt.trim() : "";
      if (alt) parts.push(alt);
      continue;
    }
    if (entry._type !== "block" || !Array.isArray(entry.children)) continue;
    const text = entry.children
      .map((child) => (typeof child.text === "string" ? child.text : ""))
      .join("")
      .replace(/\s+/g, " ")
      .trim();
    if (text) parts.push(text);
  }
  return parts.join("\n\n");
}

export function visiblePlainText(value: unknown): string {
  return stegaClean(flattenPortableText(value));
}
