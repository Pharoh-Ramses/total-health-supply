import { defaultHomepageContent } from "@/lib/content/homepage-defaults";
import {
  defaultPracticeSolutionSlugs,
  getDefaultPracticeSolution,
} from "@/lib/content/practice-solution-defaults";
import type {
  HomepageContent,
  HomepageStats,
  TrustStat,
} from "@/lib/content/homepage-types";
import {
  getPublicCatalogCounts,
  getPublicHighlights,
} from "@/lib/public-catalog";

function resolveTrustStats(
  stats: TrustStat[],
  { productCount, brandCount }: HomepageStats,
): Array<{ value: string; label: string }> {
  return stats.map((stat) => {
    if (stat.useLiveProductCount && productCount > 0) {
      return {
        value: `${productCount.toLocaleString()}+`,
        label: stat.label,
      };
    }

    if (stat.useLiveBrandCount && brandCount > 0) {
      return {
        value: `${brandCount.toLocaleString()}+`,
        label: stat.label,
      };
    }

    return { value: stat.value, label: stat.label };
  });
}

export async function getHomepageData(): Promise<{
  content: HomepageContent;
  stats: HomepageStats;
}> {
  const [stats, bestSellers] = await Promise.all([
    getPublicCatalogCounts(),
    getPublicHighlights(8),
  ]);

  const practiceNavLinks = defaultHomepageContent.practiceNavLinks.length
    ? defaultHomepageContent.practiceNavLinks
    : defaultPracticeSolutionSlugs.flatMap((slug) => {
        const page = getDefaultPracticeSolution(slug);
        return page ? [{ title: page.title, href: `/${page.slug}` }] : [];
      });

  const content: HomepageContent = {
    ...defaultHomepageContent,
    practiceNavLinks,
    trustStats: resolveTrustStats(defaultHomepageContent.trustStats, stats),
    bestSellers,
  };

  return { content, stats };
}
