import type { Testimonial } from "@/lib/content/homepage-types";
import type { ProductListItem, SolutionProductListItem } from "@/lib/catalog/types";

export type SolutionCta = {
  label: string;
  href: string;
};

export type SolutionBenefit = {
  title: string;
  description: string;
};

export type SolutionWhoItsForItem = {
  id?: string | null;
  text: string;
};

export type SolutionKit = {
  id?: string | null;
  title: string;
  description: string;
  products: SolutionProductListItem[];
};

export type SolutionFaq = {
  id?: string | null;
  question: string;
  answer: string;
};

export type SolutionProductCollection = {
  _key: string;
  title: string;
  categoryId: string | null;
  categorySlug: string | null;
  products: ProductListItem[];
};

export type PracticeSolutionPage = {
  title: string;
  slug: string;
  eyebrow: string;
  headline: string;
  description: string;
  heroImageUrl: string | null;
  heroImageAlt: string | null;
  primaryCta: SolutionCta | null;
  secondaryCta: SolutionCta | null;
  whoItsForHeadline: string;
  whoItsFor: SolutionWhoItsForItem[];
  benefitsHeadline: string;
  benefits: SolutionBenefit[];
  kitsHeadline: string;
  kits: SolutionKit[];
  productsHeadline: string;
  productCollections: SolutionProductCollection[];
  products: SolutionProductListItem[];
  faqsHeadline: string;
  faqs: SolutionFaq[];
  testimonialsHeadline: string;
  testimonials: Testimonial[];
  seoTitle?: string | null;
  seoDescription?: string | null;
  /** CMS seed only (seo.focusKeyword); not rendered on the page. */
  seoFocusKeyword?: string | null;
};
