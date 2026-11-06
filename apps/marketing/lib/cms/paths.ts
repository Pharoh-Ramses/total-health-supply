const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const RESERVED_SLUGS = [
  "account",
  "api",
  "cart",
  "categories",
  "checkout",
  "contact",
  "icon",
  "manage",
  "products",
  "robots",
  "search",
  "sign-in",
  "sign-up",
  "sitemap",
  "studio",
] as const;

const reservedSlugSet = new Set<string>(RESERVED_SLUGS);

export function parseSlug(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const slug = input.normalize("NFKC").trim();
  if (slug !== input.trim()) return null;
  if (!SLUG_PATTERN.test(slug)) return null;
  if (reservedSlugSet.has(slug)) return null;
  return slug;
}

export function isReservedSlug(input: string): boolean {
  return reservedSlugSet.has(input);
}

export function canonicalPathForSlug(slug: string): `/${string}` {
  return `/${slug}`;
}

export const HOME_DOCUMENT_ID = "homePage";
export const SETTINGS_DOCUMENT_ID = "siteSettings";

export const PAGE_TYPES = [
  "homePage",
  "practicePage",
  "landingPage",
  "policyPage",
] as const;

export type PageType = (typeof PAGE_TYPES)[number];

export const SECTION_TYPES = [
  "hero",
  "practiceDirectory",
  "benefits",
  "imageText",
  "orderingSteps",
  "promotionReference",
  "productCollection",
  "workflowKit",
  "testimonials",
  "partners",
  "faq",
  "quoteCta",
  "richText",
] as const;

export type SectionType = (typeof SECTION_TYPES)[number];

export function sectionDomId(pageId: string, sectionKey: string): string {
  return `${domToken(pageId)}-${domToken(sectionKey)}`;
}

export function itemDomId(
  pageId: string,
  sectionKey: string,
  itemKey: string,
): string {
  return `${sectionDomId(pageId, sectionKey)}-${domToken(itemKey)}`;
}

function domToken(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]/g, "");
}

export function assertSingleLeadingHero(
  sections: readonly { _type?: string }[],
): string | null {
  if (sections.length === 0) return "A page needs a hero section.";
  if (sections[0]?._type !== "hero") return "The hero section must be first.";
  const heroes = sections.filter((section) => section._type === "hero").length;
  if (heroes !== 1) return "A page needs exactly one hero section.";
  return null;
}
