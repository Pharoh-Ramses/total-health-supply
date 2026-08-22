import type { Metadata } from "next";

import { AnnouncementBar } from "@/components/home/announcement-bar";
import { BestSellersSection } from "@/components/home/best-sellers-section";
import { HeroSection } from "@/components/home/hero-section";
import { PartnersSection } from "@/components/home/partners-section";
import { PracticeNavSection } from "@/components/home/practice-nav-section";
import { PromotionsSection } from "@/components/home/promotions-section";
import { TestimonialsSection } from "@/components/home/testimonials-section";
import { TrustSection } from "@/components/home/trust-section";
import { getHomepageData } from "@/lib/content/get-homepage-data";
import { getThsPromotions } from "@/lib/convex/promotions";
import {
  itemListJsonLd,
  serializeJsonLd,
  webPageJsonLd,
  websiteJsonLd,
} from "@/lib/seo/json-ld";
import {
  SITE_DEFAULT_DESCRIPTION,
  SITE_DEFAULT_TITLE,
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
    getThsPromotions(),
  ]);

  const pageTitle = content.seo.metaTitle?.trim() || SITE_DEFAULT_TITLE;
  const pageDescription =
    content.seo.metaDescription?.trim() || SITE_DEFAULT_DESCRIPTION;

  const structuredData = [
    websiteJsonLd(),
    webPageJsonLd({
      name: pageTitle,
      description: pageDescription,
      path: "/",
    }),
  ];

  if (content.bestSellers.length > 0) {
    structuredData.push(
      itemListJsonLd({
        name: "Best sellers",
        description: `Popular medical supplies from ${SITE_DEFAULT_TITLE}`,
        items: content.bestSellers.map((product) => ({
          name: product.title,
          path: `/products/${product.slug}`,
          image: product.imageUrl,
        })),
      }),
    );
  }

  return (
    <>
      {structuredData.map((data, index) => (
        <script
          key={`home-jsonld-${index}`}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
        />
      ))}
      <AnnouncementBar announcement={content.announcement} />
      <HeroSection
        content={{
          heroHeadline: content.heroHeadline,
          heroDescription: content.heroDescription,
          heroPromo: content.heroPromo,
        }}
      />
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
      <PartnersSection
        headline={content.partnersHeadline}
        partners={content.partners}
      />
    </>
  );
}
