import {
  bestSellerFallbackQuery,
  brandsCountQuery,
  homepageQuery,
  productsCountQuery,
} from "@/lib/sanity/queries";
import { defaultHomepageContent } from "@/lib/sanity/homepage-defaults";
import type {
  HomepageContent,
  HomepageStats,
  TrustStat,
} from "@/lib/sanity/homepage-types";
import type { ProductListItem } from "@/lib/sanity/types";
import { client } from "@/sanity/lib/client";

type HomepageQueryResult = {
  heroHeadline?: string | null;
  heroDescription?: string | null;
  heroPromo?: HomepageContent["heroPromo"] | null;
  industrySegments?: HomepageContent["industrySegments"] | null;
  trustHeadline?: string | null;
  trustImageUrl?: string | null;
  trustImageAlt?: string | null;
  trustStats?: TrustStat[] | null;
  bestSellers?: ProductListItem[] | null;
  testimonialsHeadline?: string | null;
  testimonials?: HomepageContent["testimonials"] | null;
  partnersHeadline?: string | null;
  partners?: HomepageContent["partners"] | null;
};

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
  const [cms, productCount, brandCount, fallbackBestSellers] = await Promise.all([
    client.fetch<HomepageQueryResult | null>(homepageQuery),
    client.fetch<number>(productsCountQuery),
    client.fetch<number>(brandsCountQuery),
    client.fetch<ProductListItem[]>(bestSellerFallbackQuery),
  ]);

  const stats: HomepageStats = { productCount, brandCount };
  const defaults = defaultHomepageContent;

  const bestSellers =
    cms?.bestSellers?.filter(Boolean).length
      ? cms.bestSellers.filter(Boolean)
      : fallbackBestSellers.length > 0
        ? fallbackBestSellers
        : defaults.bestSellers;

  const heroPromoBase = cms?.heroPromo?.headline
    ? {
        enabled: cms.heroPromo.enabled ?? true,
        eyebrow: cms.heroPromo.eyebrow,
        headline: cms.heroPromo.headline,
        description: cms.heroPromo.description,
        ctaLabel: cms.heroPromo.ctaLabel ?? "Shop now",
        ctaHref:
          cms.heroPromo.ctaHref ??
          (cms.heroPromo.product?.slug
            ? `/products/${cms.heroPromo.product.slug}`
            : null),
        imageUrl: cms.heroPromo.imageUrl,
        imageAlt: cms.heroPromo.imageAlt,
        product: cms.heroPromo.product ?? null,
      }
    : defaults.heroPromo;

  const heroPromo = {
    ...heroPromoBase,
    ctaHref:
      heroPromoBase.ctaHref ??
      (heroPromoBase.product?.slug
        ? `/products/${heroPromoBase.product.slug}`
        : "/products"),
  };

  const trustStatsSource =
    cms?.trustStats?.length ? cms.trustStats : defaults.trustStats;

  const content: HomepageContent = {
    heroHeadline: cms?.heroHeadline ?? defaults.heroHeadline,
    heroDescription: cms?.heroDescription ?? defaults.heroDescription,
    heroPromo,
    industrySegments:
      cms?.industrySegments?.length
        ? cms.industrySegments
        : defaults.industrySegments,
    trustHeadline: cms?.trustHeadline ?? defaults.trustHeadline,
    trustImageUrl: cms?.trustImageUrl ?? defaults.trustImageUrl,
    trustImageAlt: cms?.trustImageAlt ?? defaults.trustImageAlt,
    trustStats: resolveTrustStats(trustStatsSource, stats),
    bestSellers,
    testimonialsHeadline:
      cms?.testimonialsHeadline ?? defaults.testimonialsHeadline,
    testimonials:
      cms?.testimonials?.length ? cms.testimonials : defaults.testimonials,
    partnersHeadline: cms?.partnersHeadline ?? defaults.partnersHeadline,
    partners: cms?.partners?.length ? cms.partners : defaults.partners,
  };

  return { content, stats };
}
