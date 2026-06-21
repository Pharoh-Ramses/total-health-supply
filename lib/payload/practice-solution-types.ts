import type { Testimonial } from "./homepage-types";
import type { ProductListItem, SolutionProductListItem } from "./types";

export type SolutionBenefit = {
  title: string;
  description: string;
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
  benefitsHeadline: string;
  benefits: SolutionBenefit[];
  productsHeadline: string;
  productCollections: SolutionProductCollection[];
  products: SolutionProductListItem[];
  testimonialsHeadline: string;
  testimonials: Testimonial[];
  seoTitle?: string | null;
  seoDescription?: string | null;
};
