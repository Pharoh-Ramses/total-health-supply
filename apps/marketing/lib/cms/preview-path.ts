import { parseSlug } from "@/lib/cms/paths";

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export function previewRedirectPath(input: unknown): "/" | `/${string}` | null {
  if (typeof input !== "string" || input.length === 0 || input.length > 200) {
    return null;
  }
  if (CONTROL_CHARS.test(input) || input.includes("\\") || input.includes("%")) {
    return null;
  }
  if (input.startsWith("//") || input.includes("://") || input.includes("?")) {
    return null;
  }
  const hashAt = input.indexOf("#");
  const path = hashAt === -1 ? input : input.slice(0, hashAt);
  if (path !== "/" && !path.startsWith("/")) return null;
  if (path.includes("//")) return null;
  if (path === "/") return "/";
  const segments = path.split("/");
  if (segments.length !== 2 || segments[0] !== "") return null;
  const slug = parseSlug(segments[1]);
  if (!slug) return null;
  return `/${slug}`;
}
