import { TestimonialsSection } from "@/components/home/testimonials-section";
import { SolutionBenefits } from "@/components/solutions/solution-benefits";
import { SolutionHero } from "@/components/solutions/solution-hero";
import { SolutionProducts } from "@/components/solutions/solution-products";
import type { PracticeSolutionPage } from "@/lib/payload/practice-solution-types";

export function SolutionPage({ page }: { page: PracticeSolutionPage }) {
  return (
    <>
      <SolutionHero
        eyebrow={page.eyebrow}
        headline={page.headline}
        description={page.description}
        heroImageUrl={page.heroImageUrl}
        heroImageAlt={page.heroImageAlt}
      />
      <SolutionBenefits
        headline={page.benefitsHeadline}
        benefits={page.benefits}
      />
      <SolutionProducts
        headline={page.productsHeadline}
        collections={page.productCollections}
        products={page.products}
      />
      <TestimonialsSection
        headline={page.testimonialsHeadline}
        testimonials={page.testimonials}
      />
    </>
  );
}
