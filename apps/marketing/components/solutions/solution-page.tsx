import { TestimonialsSection } from "@/components/home/testimonials-section";
import { SolutionBenefits } from "@/components/solutions/solution-benefits";
import { SolutionFaqs } from "@/components/solutions/solution-faqs";
import { SolutionHero } from "@/components/solutions/solution-hero";
import { SolutionKits } from "@/components/solutions/solution-kits";
import { SolutionProducts } from "@/components/solutions/solution-products";
import { SolutionWhoItsFor } from "@/components/solutions/solution-who-its-for";
import type { PracticeSolutionPage } from "@/lib/content/practice-solution-types";

export function SolutionPage({ page }: { page: PracticeSolutionPage }) {
  return (
    <>
      <SolutionHero
        eyebrow={page.eyebrow}
        headline={page.headline}
        description={page.description}
        heroImageUrl={page.heroImageUrl}
        heroImageAlt={page.heroImageAlt}
        primaryCta={page.primaryCta}
        secondaryCta={page.secondaryCta}
      />
      <SolutionWhoItsFor
        headline={page.whoItsForHeadline}
        items={page.whoItsFor}
      />
      <SolutionBenefits
        headline={page.benefitsHeadline}
        benefits={page.benefits}
      />
      <SolutionKits headline={page.kitsHeadline} kits={page.kits} />
      <SolutionProducts
        headline={page.productsHeadline}
        collections={page.productCollections}
        products={page.products}
      />
      <SolutionFaqs headline={page.faqsHeadline} faqs={page.faqs} />
      <TestimonialsSection
        headline={page.testimonialsHeadline}
        testimonials={page.testimonials}
      />
    </>
  );
}
