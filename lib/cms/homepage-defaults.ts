import type { HomepageContent, TrustStat } from "./homepage-types";

type HomepageDefaults = Omit<HomepageContent, "trustStats" | "bestSellers"> & {
  trustStats: TrustStat[];
  bestSellers: HomepageContent["bestSellers"];
};

export const defaultHomepageContent: HomepageDefaults = {
  heroHeadline: "Find the right supply, right now",
  heroDescription:
    "Search our full catalog by product name or SKU. Built for clinics, ASCs, and care teams that need speed and accuracy.",
  heroPromo: {
    enabled: true,
    eyebrow: "Limited time",
    headline: "Nitrile exam glove sale",
    description: "$12.85 per 300/bx — in stock and ready to ship.",
    ctaLabel: "Shop now",
    ctaHref: "/search?q=nitrile+gloves",
    imageUrl: null,
    imageAlt: "Nitrile exam gloves",
    product: null,
  },
  industrySegments: [
    { title: "Ambulatory surgery centers", iconKey: "surgery" },
    { title: "Home healthcare", iconKey: "home" },
    { title: "Urgent care", iconKey: "urgent" },
    { title: "Medical groups", iconKey: "medical-group" },
    { title: "Nursing homes", iconKey: "nursing" },
    { title: "Hospice", iconKey: "hospice" },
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
