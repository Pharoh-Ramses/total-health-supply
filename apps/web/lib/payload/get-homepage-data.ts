import { cachePayloadQuery } from "@/lib/payload/cache";
import { defaultHomepageContent } from "@/lib/payload/homepage-defaults";
import type {
  HomepageAnnouncement,
  HomepageContent,
  HomepageSeo,
  HomepageStats,
  IndustryIconKey,
  PracticeNavLink,
  PromoCard,
  PromoEmphasis,
  TrustStat,
} from "@/lib/payload/homepage-types";
import { getPayloadClient } from "@/lib/payload/client";
import {
  asString,
  getMediaAlt,
  getMediaUrl,
  mapProductListItem,
} from "@/lib/payload/mappers";
import { getPracticeSolutionNav } from "@/lib/payload/get-practice-solution";
import {
  getBrandsCount,
  getFeaturedProducts,
  getProductsCount,
} from "@/lib/payload/queries";
import type { ProductListItem } from "@/lib/payload/types";

type AnyRecord = Record<string, unknown>;

const industryIconKeys = new Set<IndustryIconKey>([
  "surgery",
  "home",
  "urgent",
  "medical-group",
  "nursing",
  "hospice",
]);

function isRecord(value: unknown): value is AnyRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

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

function mapTrustStats(value: unknown): TrustStat[] {
  if (!Array.isArray(value)) return [];

  return value.filter(isRecord).flatMap((stat) => {
    const value = asString(stat.value);
    const label = asString(stat.label);
    if (!value || !label) return [];

    return [
      {
        value,
        label,
        useLiveProductCount: stat.useLiveProductCount === true,
        useLiveBrandCount: stat.useLiveBrandCount === true,
      },
    ];
  });
}

function mapIndustrySegments(value: unknown): HomepageContent["industrySegments"] {
  if (!Array.isArray(value)) return [];

  return value.filter(isRecord).flatMap((segment) => {
    const title = asString(segment.title);
    const iconKey = asString(segment.iconKey);

    if (!title || !iconKey || !industryIconKeys.has(iconKey as IndustryIconKey)) {
      return [];
    }

    return [
      {
        title,
        iconKey: iconKey as IndustryIconKey,
        href: asString(segment.href),
      },
    ];
  });
}

function mapTestimonials(value: unknown): HomepageContent["testimonials"] {
  if (!Array.isArray(value)) return [];

  return value.filter(isRecord).flatMap((testimonial) => {
    const quote = asString(testimonial.quote);
    const author = asString(testimonial.author);
    if (!quote || !author) return [];

    return [
      {
        quote,
        author,
        role: asString(testimonial.role),
        organization: asString(testimonial.organization),
      },
    ];
  });
}

function mapPartners(value: unknown): HomepageContent["partners"] {
  if (!Array.isArray(value)) return [];

  return value.filter(isRecord).flatMap((partner) => {
    const name = asString(partner.name);
    if (!name) return [];

    return [
      {
        name,
        logoUrl: getMediaUrl(partner.logo),
        url: asString(partner.url),
      },
    ];
  });
}

function mapProductRelationship(value: unknown): ProductListItem | null {
  return isRecord(value) ? mapProductListItem(value) : null;
}

function mapProductRelationships(value: unknown): ProductListItem[] {
  if (!Array.isArray(value)) return [];
  return value.map(mapProductRelationship).filter(Boolean) as ProductListItem[];
}

function mapPromoEmphasis(value: unknown): PromoEmphasis {
  return value === "featured" ? "featured" : "standard";
}

function mapPromoCard(value: unknown): PromoCard | null {
  if (!isRecord(value)) return null;

  const headline = asString(value.headline);
  if (!headline) return null;

  const product = mapProductRelationship(value.product);

  return {
    enabled: value.enabled !== false,
    eyebrow: asString(value.eyebrow),
    headline,
    description: asString(value.description),
    ctaLabel: asString(value.ctaLabel) ?? "Shop now",
    ctaHref:
      asString(value.ctaHref) ??
      (product?.slug ? `/products/${product.slug}` : null),
    emphasis: mapPromoEmphasis(value.emphasis),
    imageUrl: getMediaUrl(value.image) ?? product?.imageUrl,
    imageAlt: getMediaAlt(value.image) ?? product?.imageAlt ?? headline,
    product,
  };
}

function finalizePromo(promo: PromoCard): PromoCard {
  return {
    ...promo,
    ctaHref:
      promo.ctaHref ??
      (promo.product?.slug ? `/products/${promo.product.slug}` : "/products"),
  };
}

function mapPromotions(value: unknown): PromoCard[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(mapPromoCard)
    .filter((promo): promo is PromoCard => Boolean(promo))
    .map(finalizePromo)
    .filter((promo) => promo.enabled);
}

function mapSeo(value: unknown): HomepageSeo {
  if (!isRecord(value)) return defaultHomepageContent.seo;
  return {
    metaTitle: asString(value.metaTitle) ?? defaultHomepageContent.seo.metaTitle,
    metaDescription:
      asString(value.metaDescription) ??
      defaultHomepageContent.seo.metaDescription,
    focusKeyword:
      asString(value.focusKeyword) ?? defaultHomepageContent.seo.focusKeyword,
  };
}

function mapAnnouncement(value: unknown): HomepageAnnouncement {
  const defaults = defaultHomepageContent.announcement;
  if (!isRecord(value)) return defaults;

  const text = asString(value.text) ?? defaults.text;
  const enabled =
    (value.enabled == null ? defaults.enabled : value.enabled === true) &&
    Boolean(text);

  return {
    enabled,
    text,
    ctaLabel: asString(value.ctaLabel) ?? defaults.ctaLabel,
    ctaHref: asString(value.ctaHref) ?? defaults.ctaHref,
    dismissible: value.dismissible !== false,
  };
}

function resolvePracticeNavLinks(
  cmsSegments: HomepageContent["industrySegments"],
  practicePages: Array<{ title: string; slug: string }>,
): PracticeNavLink[] {
  const linkedSegments = cmsSegments
    .filter((segment) => Boolean(segment.href))
    .map((segment) => ({
      title: segment.title,
      href: segment.href as string,
      iconKey: segment.iconKey,
    }));

  // CMS quick links win only when editors explicitly set destinations.
  if (linkedSegments.length > 0) return linkedSegments;

  if (practicePages.length > 0) {
    return practicePages.map((page) => ({
      title: page.title,
      href: `/${page.slug}`,
      iconKey: null,
    }));
  }

  return defaultHomepageContent.practiceNavLinks;
}

async function loadHomepageData(): Promise<{
  content: HomepageContent;
  stats: HomepageStats;
}> {
  const payload = await getPayloadClient();

  const [
    cms,
    productCount,
    brandCount,
    fallbackBestSellers,
    practicePages,
  ] = await Promise.all([
    payload.findGlobal({ slug: "homepage", depth: 2 }),
    getProductsCount(),
    getBrandsCount(),
    getFeaturedProducts(8),
    getPracticeSolutionNav(),
  ]);

  const cmsRecord: AnyRecord = isRecord(cms) ? (cms as unknown as AnyRecord) : {};
  const stats: HomepageStats = { productCount, brandCount };
  const defaults = defaultHomepageContent;

  const cmsBestSellers = mapProductRelationships(cmsRecord.bestSellers);
  const bestSellers =
    cmsBestSellers.length > 0
      ? cmsBestSellers
      : fallbackBestSellers.length > 0
        ? fallbackBestSellers
        : defaults.bestSellers;

  const mappedHeroPromo = mapPromoCard(cmsRecord.heroPromo);
  const heroPromo = finalizePromo(
    mappedHeroPromo
      ? { ...mappedHeroPromo, emphasis: "featured" }
      : defaults.heroPromo,
  );

  const cmsTrustStats = mapTrustStats(cmsRecord.trustStats);
  const trustStatsSource = cmsTrustStats.length ? cmsTrustStats : defaults.trustStats;
  const cmsIndustrySegments = mapIndustrySegments(cmsRecord.industrySegments);
  const industrySegments = cmsIndustrySegments.length
    ? cmsIndustrySegments
    : defaults.industrySegments;
  const testimonials = mapTestimonials(cmsRecord.testimonials);
  const partners = mapPartners(cmsRecord.partners);
  const promotions = mapPromotions(cmsRecord.promotions);

  const content: HomepageContent = {
    seo: mapSeo(cmsRecord.seo),
    announcement: mapAnnouncement(cmsRecord.announcement),
    heroHeadline: asString(cmsRecord.heroHeadline) ?? defaults.heroHeadline,
    heroDescription:
      asString(cmsRecord.heroDescription) ?? defaults.heroDescription,
    heroPromo,
    practiceNavHeadline:
      asString(cmsRecord.practiceNavHeadline) ?? defaults.practiceNavHeadline,
    practiceNavLinks: resolvePracticeNavLinks(
      cmsIndustrySegments,
      practicePages,
    ),
    industrySegments,
    promotionsHeadline:
      asString(cmsRecord.promotionsHeadline) ?? defaults.promotionsHeadline,
    promotions: promotions.length ? promotions : defaults.promotions.filter((p) => p.enabled),
    trustHeadline: asString(cmsRecord.trustHeadline) ?? defaults.trustHeadline,
    trustImageUrl: getMediaUrl(cmsRecord.trustImage) ?? defaults.trustImageUrl,
    trustImageAlt: getMediaAlt(cmsRecord.trustImage) ?? defaults.trustImageAlt,
    trustStats: resolveTrustStats(trustStatsSource, stats),
    bestSellers,
    testimonialsHeadline:
      asString(cmsRecord.testimonialsHeadline) ?? defaults.testimonialsHeadline,
    testimonials: testimonials.length ? testimonials : defaults.testimonials,
    partnersHeadline:
      asString(cmsRecord.partnersHeadline) ?? defaults.partnersHeadline,
    partners: partners.length ? partners : defaults.partners,
  };

  return { content, stats };
}

function fallbackHomepageData(): {
  content: HomepageContent;
  stats: HomepageStats;
} {
  const defaults = defaultHomepageContent;
  const stats: HomepageStats = { productCount: 0, brandCount: 0 };
  return {
    stats,
    content: {
      ...defaults,
      practiceNavLinks: defaults.practiceNavLinks,
      promotions: defaults.promotions.filter((promo) => promo.enabled),
      trustStats: resolveTrustStats(defaults.trustStats, stats),
    },
  };
}

export const getHomepageData = cachePayloadQuery(
  async (): Promise<{
    content: HomepageContent;
    stats: HomepageStats;
  }> => {
    try {
      return await loadHomepageData();
    } catch (error) {
      console.error("[homepage] Payload unavailable; using defaults", error);
      return fallbackHomepageData();
    }
  },
  ["homepage-data"],
  {
    revalidate: 3600,
    tags: ["payload", "homepage", "products", "brands", "practice-solutions"],
  },
);
