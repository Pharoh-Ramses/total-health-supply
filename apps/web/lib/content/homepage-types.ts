import type { ProductListItem } from "@/lib/catalog/types";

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
  href?: string | null;
};

export type TrustStat = {
  value: string;
  label: string;
  useLiveProductCount?: boolean;
  useLiveBrandCount?: boolean;
};

export type PromoEmphasis = "standard" | "featured";

export type PromoCard = {
  enabled: boolean;
  eyebrow?: string | null;
  headline: string;
  description?: string | null;
  ctaLabel: string;
  ctaHref?: string | null;
  emphasis: PromoEmphasis;
  imageUrl?: string | null;
  imageAlt?: string | null;
  product?: ProductListItem | null;
};

export type HeroPromo = PromoCard;

export type HomepageAnnouncement = {
  enabled: boolean;
  text: string;
  ctaLabel: string;
  ctaHref?: string | null;
  dismissible: boolean;
};

export type HomepageSeo = {
  metaTitle?: string | null;
  metaDescription?: string | null;
  focusKeyword?: string | null;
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

export type PracticeNavLink = {
  title: string;
  href: string;
  iconKey?: IndustryIconKey | null;
};

export type HomepageContent = {
  seo: HomepageSeo;
  announcement: HomepageAnnouncement;
  heroHeadline: string;
  heroDescription: string;
  heroPromo: HeroPromo;
  practiceNavHeadline: string;
  practiceNavLinks: PracticeNavLink[];
  industrySegments: IndustrySegment[];
  promotionsHeadline: string;
  promotions: PromoCard[];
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
