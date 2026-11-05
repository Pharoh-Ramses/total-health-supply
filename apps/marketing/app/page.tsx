import type { Metadata } from "next";

import { AnnouncementBar } from "@/components/home/announcement-bar";
import { BestSellersSection } from "@/components/home/best-sellers-section";
import { HeroSection } from "@/components/home/hero-section";
import { HomeFaqSection } from "@/components/home/home-faq-section";
import { IndustryStrip } from "@/components/home/industry-strip";
import { PartnersSection } from "@/components/home/partners-section";
import { PracticeNavSection } from "@/components/home/practice-nav-section";
import { PromotionsSection } from "@/components/home/promotions-section";
import { TestimonialsSection } from "@/components/home/testimonials-section";
import { TrustSection } from "@/components/home/trust-section";
import { JsonLdScript } from "@/components/json-ld";
import { getHomepageData } from "@/lib/content/get-homepage-data";
import { shopProductHref } from "@/lib/links";
import { getShopOrigin } from "@/lib/origins";
import { getPublicPromotions } from "@/lib/public-catalog";
import { HOME_FAQS } from "@/lib/seo/home-faqs";
import {
  faqJsonLd,
  itemListJsonLd,
  jsonLdGraph,
  webPageJsonLd,
  websiteJsonLd,
} from "@/lib/seo/json-ld";
import {
  SITE_DEFAULT_DESCRIPTION,
  SITE_DEFAULT_TITLE,
  SITE_NAME,
  buildPageMetadata,
} from "@/lib/seo/metadata";

export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  try {
    const { content } = await getHomepageData();
    const title = content.seo.metaTitle?.trim() || SITE_DEFAULT_TITLE;
    const description =
      content.seo.metaDescription?.trim() || SITE_DEFAULT_DESCRIPTION;

    return {
      ...buildPageMetadata({
        title,
        description,
        path: "/",
      }),
      // Avoid layout title template doubling the full brand title.
      title: { absolute: title },
    };
  } catch {
    return {
      ...buildPageMetadata({
        title: SITE_DEFAULT_TITLE,
        description: SITE_DEFAULT_DESCRIPTION,
        path: "/",
      }),
      title: { absolute: SITE_DEFAULT_TITLE },
    };
  }
}

export default async function HomePage() {
  const [{ content, stats }, convexPromotions] = await Promise.all([
    getHomepageData(),
    getPublicPromotions(),
  ]);

  const pageTitle = content.seo.metaTitle?.trim() || SITE_DEFAULT_TITLE;
  const pageDescription =
    content.seo.metaDescription?.trim() || SITE_DEFAULT_DESCRIPTION;

  const graphNodes = [
    websiteJsonLd(),
    webPageJsonLd({
      name: pageTitle,
      description: pageDescription,
      path: "/",
    }),
    faqJsonLd(HOME_FAQS),
  ];

  if (content.bestSellers.length > 0) {
    graphNodes.push(
      itemListJsonLd({
        name: "Best sellers",
        description: `Popular medical supplies from ${SITE_NAME}`,
        items: content.bestSellers.map((product) => ({
          name: product.title,
          path: shopProductHref(product.slug, getShopOrigin()),
          image: product.imageUrl,
        })),
      }),
    );
  }

  return (
    <>
      <JsonLdScript data={jsonLdGraph(graphNodes)} />
      <AnnouncementBar announcement={content.announcement} />
      <HeroSection
        content={{
          heroHeadline: content.heroHeadline,
          heroDescription: content.heroDescription,
          heroPromo: content.heroPromo,
        }}
      />
      <IndustryStrip segments={content.industrySegments} />
      <PracticeNavSection
        headline={content.practiceNavHeadline}
        links={content.practiceNavLinks}
      />
      <PromotionsSection
        headline={content.promotionsHeadline}
        promotions={
          convexPromotions.length > 0 ? convexPromotions : content.promotions
        }
      />
      <TrustSection
        headline={content.trustHeadline}
        imageUrl={content.trustImageUrl}
        imageAlt={content.trustImageAlt}
        stats={content.trustStats}
      />
      <BestSellersSection
        products={content.bestSellers}
        productCount={stats.productCount}
      />
      <TestimonialsSection
        headline={content.testimonialsHeadline}
        testimonials={content.testimonials}
      />
      <HomeFaqSection />
      <PartnersSection
        headline={content.partnersHeadline}
        partners={content.partners}
      />
    </>
  );
}
