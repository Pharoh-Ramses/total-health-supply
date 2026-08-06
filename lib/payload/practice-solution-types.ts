import type { Testimonial } from "./homepage-types";
import type { ProductListItem, SolutionProductListItem } from "./types";

export type SolutionCta = {
  label: string;
  href: string;
};

export type SolutionBenefit = {
  title: string;
  description: string;
};

export type SolutionWhoItsForItem = {
  text: string;
};

export type SolutionKit = {
  title: string;
  description: string;
  products: ProductListItem[];
};

export type SolutionFaq = {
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
};
