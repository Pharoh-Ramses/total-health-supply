import { createHash } from "node:crypto";

import { canonicalPathForSlug, HOME_DOCUMENT_ID } from "@/lib/cms/paths";

export function documentIdForPath(path: "/" | `/${string}`): string {
  if (path === "/") return HOME_DOCUMENT_ID;
  return `page-${createHash("sha256").update(path).digest("hex")}`;
}

export function documentIdForSlug(slug: string): string {
  return documentIdForPath(canonicalPathForSlug(slug));
}

export function draftIdFor(id: string): string {
  return id.startsWith("drafts.") ? id : `drafts.${id}`;
}

export function publishedIdFor(id: string): string {
  return id.replace(/^drafts\./, "");
}

export function contentId(prefix: string, source: string): string {
  return `${prefix}-${createHash("sha256").update(source).digest("hex")}`;
}

export function sourceHash(value: unknown): string {
  return createHash("sha256").update(stableJson(value)).digest("hex");
}

export function stableKey(source: string): string {
  return createHash("sha256").update(source).digest("hex").slice(0, 12);
}

export function sha1Bytes(bytes: Uint8Array): string {
  return createHash("sha1").update(bytes).digest("hex");
}

function stableJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return Object.keys(record)
      .sort()
      .reduce<Record<string, unknown>>((sorted, key) => {
        sorted[key] = sortValue(record[key]);
        return sorted;
      }, {});
  }
  return value;
}
