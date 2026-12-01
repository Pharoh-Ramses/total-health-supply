import { BestSellersSection } from "@/components/home/best-sellers-section";
import { HeroSection } from "@/components/home/hero-section";
import { HomeFaqSection } from "@/components/home/home-faq-section";
import { IndividualInquirySection } from "@/components/home/individual-inquiry-section";
import { IndustryStrip } from "@/components/home/industry-strip";
import { PartnersSection } from "@/components/home/partners-section";
import { PracticeNavSection } from "@/components/home/practice-nav-section";
import { PromotionsSection } from "@/components/home/promotions-section";
import { TestimonialsSection } from "@/components/home/testimonials-section";
import { TrustSection } from "@/components/home/trust-section";
import { JsonLdScript } from "@/components/json-ld";
import { shopProductHref } from "@/lib/links";
import { getShopOrigin } from "@/lib/origins";
import { getHomepageData } from "@/lib/content/get-homepage-data";
import { SITE_NAME } from "@/lib/seo/metadata";
import { HOME_FAQS } from "@/lib/seo/home-faqs";
import {
  faqJsonLd,
  itemListJsonLd,
  jsonLdGraph,
  webPageJsonLd,
  websiteJsonLd,
} from "@/lib/seo/json-ld";

export async function FallbackHomePage() {
  const { content, stats } = await getHomepageData();

  const pageTitle = content.seo.metaTitle?.trim() || SITE_NAME;
  const pageDescription =
    content.seo.metaDescription?.trim() || content.heroDescription;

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
        name: "Featured supplies",
        description: `Medical supplies from ${SITE_NAME}`,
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
        promotions={content.promotions}
      />
      <TrustSection
        headline={content.trustHeadline}
        imageUrl={content.trustImageUrl}
        imageAlt={content.trustImageAlt}
        stats={content.trustStats}
      />
      <IndividualInquirySection />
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
