import {
  defaultPracticeSolutionSlugs,
  getDefaultPracticeSolution,
} from "@/lib/content/practice-solution-defaults";
import type { PracticeSolutionPage } from "@/lib/content/practice-solution-types";

export function isKnownPracticeSolutionSlug(slug: string): boolean {
  return defaultPracticeSolutionSlugs.includes(slug);
}

export function getPracticeSolutionNav(): Array<{ title: string; slug: string }> {
  return defaultPracticeSolutionSlugs.flatMap((slug) => {
    const page = getDefaultPracticeSolution(slug);
    return page ? [{ title: page.title, slug: page.slug }] : [];
  });
}

export async function getPracticeSolution(
  slug: string,
): Promise<PracticeSolutionPage | null> {
  return getDefaultPracticeSolution(slug);
}
