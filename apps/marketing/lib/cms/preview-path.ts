import {
  urlSearchParamPreviewPerspective,
  urlSearchParamPreviewVariant,
  urlSearchParamVercelProtectionBypass,
  urlSearchParamVercelSetBypassCookie,
} from "@sanity/preview-url-secret/constants";

import { parseSlug } from "@/lib/cms/paths";

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

const SDK_REDIRECT_PARAMS = new Set([
  urlSearchParamPreviewPerspective,
  urlSearchParamPreviewVariant,
  urlSearchParamVercelProtectionBypass,
  urlSearchParamVercelSetBypassCookie,
]);

export function previewRedirectPath(input: unknown): "/" | `/${string}` | null {
  if (typeof input !== "string" || input.length === 0 || input.length > 1024) {
    return null;
  }
  if (CONTROL_CHARS.test(input) || input.includes("\\") || input.includes("%")) {
    return null;
  }
  if (input.startsWith("//") || input.includes("://")) return null;

  let url: URL;
  try {
    url = new URL(input, "http://localhost");
  } catch {
    return null;
  }
  if (url.origin !== "http://localhost") return null;
  for (const key of url.searchParams.keys()) {
    if (!SDK_REDIRECT_PARAMS.has(key)) return null;
  }

  const path = url.pathname;
  if (path.includes("//")) return null;
  if (path === "/") return "/";
  const segments = path.split("/");
  if (segments.length !== 2 || segments[0] !== "") return null;
  const slug = parseSlug(segments[1]);
  if (!slug) return null;
  return `/${slug}`;
}
