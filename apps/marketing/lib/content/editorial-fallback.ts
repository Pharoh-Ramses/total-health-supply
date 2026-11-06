import { getLegalPage } from "@/lib/content/get-legal-page";
import { getDefaultPracticeSolution } from "@/lib/content/practice-solution-defaults";
import type { LegalPage } from "@/lib/content/legal-page-types";
import type { PracticeSolutionPage } from "@/lib/content/practice-solution-types";

export type EditorialFallback =
  | { kind: "policy"; page: LegalPage }
  | { kind: "practice"; page: PracticeSolutionPage };

export async function getEditorialFallback(
  slug: string,
): Promise<EditorialFallback | null> {
  const practice = getDefaultPracticeSolution(slug);
  if (practice) return { kind: "practice", page: practice };
  const policy = await getLegalPage(slug);
  return policy ? { kind: "policy", page: policy } : null;
}
