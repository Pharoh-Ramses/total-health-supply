import { defaultHomepageContent } from "@/lib/content/homepage-defaults";
import {
  getDefaultPracticeSolution,
  defaultPracticeSolutionSlugs,
} from "@/lib/content/practice-solution-defaults";
import type {
  HomepageContent,
  HomepageStats,
  TrustStat,
} from "@/lib/content/homepage-types";
import {
  getCatalogStats,
  getFeaturedProducts,
} from "@/lib/catalog/queries";
import type { ProductListItem } from "@/lib/catalog/types";

function resolveTrustStats(
  stats: TrustStat[],
  { productCount, brandCount }: HomepageStats,
): Array<{ value: string; label: string }> {
  return stats.map((stat) => {
    if (stat.useLiveProductCount) {
      return {
        value: `${productCount.toLocaleString()}+`,
        label: stat.label,
      };
    }

    if (stat.useLiveBrandCount) {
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
    getCatalogStats(),
    getFeaturedProducts(8),
  ]);

  const practiceNavLinks = defaultHomepageContent.practiceNavLinks.length
    ? defaultHomepageContent.practiceNavLinks
    : defaultPracticeSolutionSlugs.flatMap((slug) => {
        const page = getDefaultPracticeSolution(slug);
        return page
          ? [{ title: page.title, href: `/${page.slug}` as const }]
          : [];
      });

  const content: HomepageContent = {
    ...defaultHomepageContent,
    practiceNavLinks,
    trustStats: resolveTrustStats(defaultHomepageContent.trustStats, stats),
    bestSellers: bestSellers as ProductListItem[],
  };

  return { content, stats };
}
