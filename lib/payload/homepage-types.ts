import type { ProductListItem } from "./types";

export type IndustryIconKey =
  | "surgery"
  | "home"
  | "urgent"
  | "medical-group"
  | "nursing"
  | "hospice";

export type IndustrySegment = {
  title: string;
  iconKey: IndustryIconKey;
};

export type TrustStat = {
  value: string;
  label: string;
  useLiveProductCount?: boolean;
  useLiveBrandCount?: boolean;
};

export type HeroPromo = {
  enabled: boolean;
  eyebrow?: string | null;
  headline: string;
  description?: string | null;
  ctaLabel: string;
  ctaHref?: string | null;
  imageUrl?: string | null;
  imageAlt?: string | null;
  product?: ProductListItem | null;
};

export type Testimonial = {
  quote: string;
  author: string;
  role?: string | null;
  organization?: string | null;
};

export type Partner = {
  name: string;
  logoUrl?: string | null;
  url?: string | null;
};

export type HomepageContent = {
  heroHeadline: string;
  heroDescription: string;
  heroPromo: HeroPromo;
  industrySegments: IndustrySegment[];
  trustHeadline: string;
  trustImageUrl?: string | null;
  trustImageAlt?: string | null;
  trustStats: Array<{ value: string; label: string }>;
  bestSellers: ProductListItem[];
  testimonialsHeadline: string;
  testimonials: Testimonial[];
  partnersHeadline: string;
  partners: Partner[];
};

export type HomepageStats = {
  productCount: number;
  brandCount: number;
};
