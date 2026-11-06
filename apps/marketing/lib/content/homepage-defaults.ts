import type {
  HomepageContent,
  PromoCard,
  TrustStat,
} from "@/lib/content/homepage-types";

type HomepageDefaults = Omit<
  HomepageContent,
  "trustStats" | "bestSellers" | "practiceNavLinks"
> & {
  trustStats: TrustStat[];
  bestSellers: HomepageContent["bestSellers"];
  practiceNavLinks: HomepageContent["practiceNavLinks"];
};

const glovePromo: PromoCard = {
  enabled: true,
  eyebrow: "Limited time",
  headline: "Nitrile exam glove sale",
  description: "$12.85 per 300/bx while the promotion lasts. A listing is not immediate dispatch.",
  ctaLabel: "Shop gloves",
  ctaHref: "/search?q=nitrile+gloves",
  emphasis: "featured",
  imageUrl: null,
  imageAlt: "Nitrile exam gloves",
  product: null,
};

export const defaultHomepageContent: HomepageDefaults = {
  seo: {
    metaTitle:
      "Total Health Supply — Medical Supplies for Clinics & Care Facilities",
    metaDescription:
      "Search and order medical supplies for clinics and care facilities. Fast SKU lookup across 68,000+ products with published pricing. A listing is not immediate dispatch.",
    focusKeyword: "medical supplies",
  },
  announcement: {
    enabled: true,
    text: "Nitrile exam gloves on sale — $12.85 per 300/bx while supplies last.",
    ctaLabel: "Shop the sale",
    ctaHref: "/search?q=nitrile+gloves",
    dismissible: true,
  },
  heroHeadline: "Medical supplies for clinics & care facilities",
  heroDescription:
    "Search our full catalog by product name or SKU. Built for clinics, ASCs, and care teams that need speed and accuracy.",
  heroPromo: glovePromo,
  practiceNavHeadline: "Shop by practice",
  practiceNavLinks: [
    { title: "Peptides & IV", href: "/peptides-iv-solutions", iconKey: "medical-group" },
    { title: "Urgent care", href: "/urgent-care-solutions", iconKey: "urgent" },
    { title: "MedSPA", href: "/medspa-solutions", iconKey: "medical-group" },
    { title: "OB/GYN", href: "/obgyn-solutions", iconKey: "medical-group" },
    { title: "SUD clinics", href: "/sud-solutions", iconKey: "home" },
    { title: "Primary care", href: "/direct-primary-care-solutions", iconKey: "medical-group" },
    { title: "Laboratory", href: "/laboratory-solutions", iconKey: "surgery" },
    { title: "Assisted living", href: "/assisted-living-solutions", iconKey: "nursing" },
    { title: "Concierge", href: "/concierge-medical-solutions", iconKey: "home" },
  ],
  industrySegments: [
    { title: "Ambulatory surgery centers", iconKey: "surgery", href: "/categories" },
    { title: "Home healthcare", iconKey: "home", href: "/assisted-living-solutions" },
    { title: "Urgent care", iconKey: "urgent", href: "/urgent-care-solutions" },
    { title: "Medical groups", iconKey: "medical-group", href: "/direct-primary-care-solutions" },
    { title: "Nursing homes", iconKey: "nursing", href: "/assisted-living-solutions" },
    { title: "Hospice", iconKey: "hospice", href: "/categories" },
  ],
  promotionsHeadline: "Current promotions",
  promotions: [
    {
      enabled: true,
      eyebrow: "Restock essentials",
      headline: "PPE & infection control",
      description: "Gloves, masks, and surface disinfectants listed for clinics to order.",
      ctaLabel: "Browse PPE",
      ctaHref: "/search?q=ppe",
      emphasis: "standard",
      imageUrl: null,
      imageAlt: null,
      product: null,
    },
    {
      enabled: true,
      eyebrow: "Clinic favorites",
      headline: "IV & injectables consumables",
      description: "BAC water, saline, catheters, and start kits in one place.",
      ctaLabel: "Shop IV supplies",
      ctaHref: "/peptides-iv-solutions",
      emphasis: "standard",
      imageUrl: null,
      imageAlt: null,
      product: null,
    },
  ],
  trustHeadline: "Why partner with Total Health Supply?",
  trustImageUrl:
    "https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=1200&q=80",
  trustImageAlt: "Medical supply warehouse with organized inventory shelves",
  trustStats: [
    {
      value: "68,000+",
      label: "SKUs in catalog",
      useLiveProductCount: true,
    },
    {
      value: "796+",
      label: "Brand names",
      useLiveBrandCount: true,
    },
    { value: "24/7", label: "Online order processing" },
    { value: "100%", label: "Dedicated account support" },
  ],
  bestSellers: [],
  testimonialsHeadline: "What our healthcare partners say",
  testimonials: [
    {
      quote:
        "We cut our restock time in half. SKU search and reliable stock status make procurement straightforward for our ASC.",
      author: "Operations Director",
      role: "Ambulatory surgery center",
      organization: "Southern California ASC network",
    },
    {
      quote:
        "Having one catalog with transparent pricing helps our nurses order confidently without chasing down product codes.",
      author: "Clinical Manager",
      role: "Urgent care",
      organization: "Multi-site urgent care group",
    },
    {
      quote:
        "Account support actually knows our formulary. That level of partnership is rare in medical supply.",
      author: "Materials Manager",
      role: "Home health agency",
      organization: "Regional home healthcare provider",
    },
  ],
  partnersHeadline: "Trusted by care teams nationwide",
  partners: [
    { name: "Elevated Health" },
    { name: "Sameday Health" },
    { name: "Rume Health" },
  ],
};
