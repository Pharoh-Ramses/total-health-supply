import { cachePayloadQuery } from "@/lib/payload/cache";
import { defaultHomepageContent } from "@/lib/payload/homepage-defaults";
import type {
  HomepageContent,
  HomepageStats,
  IndustryIconKey,
  TrustStat,
} from "@/lib/payload/homepage-types";
import { getPayloadClient } from "@/lib/payload/client";
import {
  asString,
  getMediaAlt,
  getMediaUrl,
  mapProductListItem,
} from "@/lib/payload/mappers";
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

    return [{ title, iconKey: iconKey as IndustryIconKey }];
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

export const getHomepageData = cachePayloadQuery(
  async (): Promise<{
    content: HomepageContent;
    stats: HomepageStats;
  }> => {
    const payload = await getPayloadClient();

  const [cms, productCount, brandCount, fallbackBestSellers] = await Promise.all([
    payload.findGlobal({ slug: "homepage", depth: 2 }),
    getProductsCount(),
    getBrandsCount(),
    getFeaturedProducts(8),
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

  const promoRecord = isRecord(cmsRecord.heroPromo) ? cmsRecord.heroPromo : null;
  const promoProduct = promoRecord
    ? mapProductRelationship(promoRecord.product)
    : null;
  const promoHeadline = promoRecord ? asString(promoRecord.headline) : null;

  const heroPromoBase =
    promoRecord && promoHeadline
      ? {
          enabled: promoRecord.enabled !== false,
          eyebrow: asString(promoRecord.eyebrow),
          headline: promoHeadline,
          description: asString(promoRecord.description),
          ctaLabel: asString(promoRecord.ctaLabel) ?? "Shop now",
          ctaHref:
            asString(promoRecord.ctaHref) ??
            (promoProduct?.slug ? `/products/${promoProduct.slug}` : null),
          imageUrl: getMediaUrl(promoRecord.image) ?? promoProduct?.imageUrl,
          imageAlt:
            getMediaAlt(promoRecord.image) ?? promoProduct?.imageAlt ?? promoHeadline,
          product: promoProduct,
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

  const cmsTrustStats = mapTrustStats(cmsRecord.trustStats);
  const trustStatsSource = cmsTrustStats.length ? cmsTrustStats : defaults.trustStats;
  const industrySegments = mapIndustrySegments(cmsRecord.industrySegments);
  const testimonials = mapTestimonials(cmsRecord.testimonials);
  const partners = mapPartners(cmsRecord.partners);

  const content: HomepageContent = {
    heroHeadline: asString(cmsRecord.heroHeadline) ?? defaults.heroHeadline,
    heroDescription: asString(cmsRecord.heroDescription) ?? defaults.heroDescription,
    heroPromo,
    industrySegments: industrySegments.length
      ? industrySegments
      : defaults.industrySegments,
    trustHeadline: asString(cmsRecord.trustHeadline) ?? defaults.trustHeadline,
    trustImageUrl: getMediaUrl(cmsRecord.trustImage) ?? defaults.trustImageUrl,
    trustImageAlt: getMediaAlt(cmsRecord.trustImage) ?? defaults.trustImageAlt,
    trustStats: resolveTrustStats(trustStatsSource, stats),
    bestSellers,
    testimonialsHeadline:
      asString(cmsRecord.testimonialsHeadline) ?? defaults.testimonialsHeadline,
    testimonials: testimonials.length ? testimonials : defaults.testimonials,
    partnersHeadline: asString(cmsRecord.partnersHeadline) ?? defaults.partnersHeadline,
    partners: partners.length ? partners : defaults.partners,
  };

    return { content, stats };
  },
  ["homepage-data"],
  {
    revalidate: 3600,
    tags: ["payload", "homepage", "products", "brands"],
  },
);
