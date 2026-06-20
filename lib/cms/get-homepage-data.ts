import "server-only";

import { defaultHomepageContent } from "@/lib/cms/homepage-defaults";
import type {
  HomepageContent,
  HomepageStats,
  TrustStat,
} from "@/lib/cms/homepage-types";
import { getPayloadClient } from "@/lib/cms/get-payload";
import { mapProductListItem } from "@/lib/cms/mappers";
import type { ProductListItem } from "@/lib/cms/types";
import {
  countDocuments,
  productListSelect,
  publishedProductsWhere,
} from "@/lib/cms/query-helpers";
import type { Homepage, Media, Product } from "@/payload-types";

function mediaUrl(media: string | number | Media | null | undefined): string | null {
  if (!media || typeof media === "string" || typeof media === "number") return null;
  return media.url ?? null;
}

function mediaAlt(media: string | number | Media | null | undefined): string | null {
  if (!media || typeof media === "string" || typeof media === "number") return null;
  return media.alt ?? null;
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

function mapHomepageProduct(product: string | number | Product): ProductListItem | null {
  if (typeof product === "string" || typeof product === "number") return null;
  return mapProductListItem(product);
}

export async function getHomepageData(): Promise<{
  content: HomepageContent;
  stats: HomepageStats;
}> {
  const payload = await getPayloadClient();

  const [homepage, productCount, brandCount, fallbackBestSellers] =
    await Promise.all([
      payload.findGlobal({ slug: "homepage", depth: 2 }),
      countDocuments("products", publishedProductsWhere()),
      countDocuments("brands"),
      payload.find({
        collection: "products",
        where: publishedProductsWhere({
          featured: { equals: true },
        }),
        sort: "-updatedAt",
        limit: 8,
        depth: 1,
        select: productListSelect,
      }),
    ]);

  const cms = homepage as Homepage;
  const stats: HomepageStats = { productCount, brandCount };
  const defaults = defaultHomepageContent;

  const bestSellers =
    cms.bestSellers
      ?.map((product) => mapHomepageProduct(product))
      .filter((product): product is ProductListItem => product != null) ?? [];

  const resolvedBestSellers =
    bestSellers.length > 0
      ? bestSellers
      : fallbackBestSellers.docs.map((product) =>
          mapProductListItem(product as Product),
        ).length > 0
        ? fallbackBestSellers.docs.map((product) =>
            mapProductListItem(product as Product),
          )
        : defaults.bestSellers;

  const heroProduct =
    cms.heroPromo?.product &&
    typeof cms.heroPromo.product !== "string" &&
    typeof cms.heroPromo.product !== "number"
      ? mapProductListItem(cms.heroPromo.product)
      : null;

  const heroPromoBase = cms.heroPromo?.headline
    ? {
        enabled: cms.heroPromo.enabled ?? true,
        eyebrow: cms.heroPromo.eyebrow ?? null,
        headline: cms.heroPromo.headline,
        description: cms.heroPromo.description ?? null,
        ctaLabel: cms.heroPromo.ctaLabel ?? "Shop now",
        ctaHref:
          cms.heroPromo.ctaHref ??
          (heroProduct?.slug ? `/products/${heroProduct.slug}` : null),
        imageUrl:
          mediaUrl(cms.heroPromo.image) ??
          heroProduct?.imageUrl ??
          null,
        imageAlt:
          mediaAlt(cms.heroPromo.image) ??
          heroProduct?.imageAlt ??
          cms.heroPromo.headline,
        product: heroProduct,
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
    cms.trustStats?.length ? cms.trustStats : defaults.trustStats;

  const content: HomepageContent = {
    heroHeadline: cms.heroHeadline ?? defaults.heroHeadline,
    heroDescription: cms.heroDescription ?? defaults.heroDescription,
    heroPromo,
    industrySegments:
      cms.industrySegments?.length
        ? cms.industrySegments.map((segment) => ({
            title: segment.title,
            iconKey: segment.iconKey,
          }))
        : defaults.industrySegments,
    trustHeadline: cms.trustHeadline ?? defaults.trustHeadline,
    trustImageUrl:
      mediaUrl(cms.trustImage) ?? defaults.trustImageUrl,
    trustImageAlt:
      mediaAlt(cms.trustImage) ?? defaults.trustImageAlt,
    trustStats: resolveTrustStats(trustStatsSource as TrustStat[], stats),
    bestSellers: resolvedBestSellers,
    testimonialsHeadline:
      cms.testimonialsHeadline ?? defaults.testimonialsHeadline,
    testimonials:
      cms.testimonials?.length ? cms.testimonials : defaults.testimonials,
    partnersHeadline: cms.partnersHeadline ?? defaults.partnersHeadline,
    partners:
      cms.partners?.length
        ? cms.partners.map((partner) => ({
            name: partner.name,
            logoUrl: mediaUrl(partner.logo),
            url: partner.url ?? null,
          }))
        : defaults.partners,
  };

  return { content, stats };
}

export async function getFeaturedProducts(
  limit = 8,
): Promise<ProductListItem[]> {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "products",
    where: publishedProductsWhere({ featured: { equals: true } }),
    sort: "-updatedAt",
    limit,
    depth: 1,
    select: productListSelect,
  });

  return result.docs.map((product) => mapProductListItem(product as Product));
}

export async function getProductsCount(): Promise<number> {
  return countDocuments("products", publishedProductsWhere());
}

export async function getBrandsCount(): Promise<number> {
  return countDocuments("brands");
}
