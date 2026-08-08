import type { Metadata } from "next";

import { BestSellersSection } from "@/components/home/best-sellers-section";
import { HeroSection } from "@/components/home/hero-section";
import { IndustryStrip } from "@/components/home/industry-strip";
import { PartnersSection } from "@/components/home/partners-section";
import { TestimonialsSection } from "@/components/home/testimonials-section";
import { TrustSection } from "@/components/home/trust-section";
import { getHomepageData } from "@/lib/payload/get-homepage-data";
import {
  SITE_DEFAULT_DESCRIPTION,
  SITE_DEFAULT_TITLE,
  buildPageMetadata,
} from "@/lib/seo/metadata";

export const revalidate = 3600;

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: SITE_DEFAULT_TITLE,
    description: SITE_DEFAULT_DESCRIPTION,
    path: "/",
  }),
  // Avoid layout title template doubling the full brand title.
  title: { absolute: SITE_DEFAULT_TITLE },
};

export default async function HomePage() {
  const { content, stats } = await getHomepageData();

  return (
    <>
      <HeroSection
        content={{
          heroHeadline: content.heroHeadline,
          heroDescription: content.heroDescription,
          heroPromo: content.heroPromo,
        }}
      />
      <IndustryStrip segments={content.industrySegments} />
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
