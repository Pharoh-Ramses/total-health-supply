import type { PracticeSolutionPage } from "./practice-solution-types";

/** Shared section headline defaults — keep in sync with collection defaultValue. */
export const PRACTICE_SOLUTION_HEADLINES = {
  whoItsFor: "Who it's for",
  benefits: "Key benefits",
  kits: "Workflow kits",
  products: "Our products",
  faqs: "Frequently asked questions",
  testimonials: "What our healthcare partners say",
} as const;

const sharedTestimonials = [
  {
    quote:
      "Fantastic business. Colin is the best — old-school, come-to-your-door and shake your hand service. Colin is always there when you need him.",
    author: "Nathan C.",
  },
  {
    quote:
      "Awesome company! Jeremy is always there when I have a question. Villard and Amanda have been amazing at pricing and shipping. I totally recommend Total Health!",
    author: "Monica Raevyn",
  },
  {
    quote: "Sam is amazing! Easy to reach and quick turnaround.",
    author: "Jimmy Estrada",
  },
];

const emptyPageExtras = {
  primaryCta: null as PracticeSolutionPage["primaryCta"],
  secondaryCta: null as PracticeSolutionPage["secondaryCta"],
  whoItsForHeadline: PRACTICE_SOLUTION_HEADLINES.whoItsFor,
  whoItsFor: [] as PracticeSolutionPage["whoItsFor"],
  kitsHeadline: PRACTICE_SOLUTION_HEADLINES.kits,
  kits: [] as PracticeSolutionPage["kits"],
  faqsHeadline: PRACTICE_SOLUTION_HEADLINES.faqs,
  faqs: [] as PracticeSolutionPage["faqs"],
};

export const defaultPracticeSolutions: PracticeSolutionPage[] = [
  {
    title: "MedSPA Solutions",
    slug: "medspa-solutions",
    eyebrow: "Medical SPA Solutions",
    headline: "Your premier partner for medical spa supplies",
    description:
      "From essential daily consumables to high-end clinical tools, we provide everything your aesthetic practice needs to deliver exceptional patient experiences while maximizing profit margins.",
    heroImageUrl: null,
    heroImageAlt: null,
    primaryCta: {
      label: "Browse catalog",
      href: "/products",
    },
    secondaryCta: {
      label: "Talk to our team",
      href: "/contact",
    },
    whoItsForHeadline: PRACTICE_SOLUTION_HEADLINES.whoItsFor,
    whoItsFor: [
      { text: "Medical spas and aesthetic clinics" },
      { text: "IV therapy and wellness suites" },
      { text: "Injectables-focused practices stocking procedure rooms daily" },
    ],
    benefitsHeadline: PRACTICE_SOLUTION_HEADLINES.benefits,
    benefits: [
      {
        title: "Premium aesthetic supplies",
        description:
          "Access top-tier consumables and clinical tools designed for the high standards of aesthetic medicine.",
      },
      {
        title: "Reliable volume fulfillment",
        description:
          "Never cancel a procedure due to missing inventory. Fast-moving items stay in stock and arrive on time.",
      },
      {
        title: "Unmatched cost control",
        description:
          "Transparent B2B wholesale pricing to help you manage overhead and increase profitability on every treatment.",
      },
    ],
    kitsHeadline: PRACTICE_SOLUTION_HEADLINES.kits,
    kits: [
      {
        title: "IV drip room starter kit",
        description:
          "Core disposables and prep supplies for a high-volume IV suite — needles, catheters, fluids path, and sharps control.",
        products: [],
      },
    ],
    productsHeadline: PRACTICE_SOLUTION_HEADLINES.products,
    productCollections: [
      { _key: "needles", title: "Needles, Syringes & IV Catheters", categoryId: null, categorySlug: null, products: [] },
      { _key: "iv-solutions", title: "IV Solutions & Injectables", categoryId: null, categorySlug: null, products: [] },
      { _key: "iv-setup", title: "IV Setup & Prep Supplies", categoryId: null, categorySlug: null, products: [] },
      { _key: "sharps", title: "Sharps Disposal Containers", categoryId: null, categorySlug: null, products: [] },
    ],
    products: [],
    faqsHeadline: PRACTICE_SOLUTION_HEADLINES.faqs,
    faqs: [
      {
        question: "Do you offer wholesale pricing for medspas?",
        answer:
          "Yes. Account holders receive transparent B2B wholesale pricing on the catalog. Contact us to set up or confirm your practice account.",
      },
      {
        question: "Can you help us stock for high-volume IV days?",
        answer:
          "We support volume reorders on fast-moving IV and injectables consumables so procedure schedules stay on track.",
      },
      {
        question: "How do I find SKUs we already use?",
        answer:
          "Use site search by product name or SKU, or start from this solution page and filter by collection.",
      },
    ],
    testimonialsHeadline: PRACTICE_SOLUTION_HEADLINES.testimonials,
    testimonials: sharedTestimonials,
  },
  {
    title: "OBGYN Solutions",
    slug: "obgyn-solutions",
    eyebrow: "OBGYN Clinic Solutions",
    headline: "Your partner in comprehensive women's healthcare",
    description:
      "Specialized supplies for obstetrics, gynecology, and women's health clinics — from exam room essentials to procedure-specific inventory your team relies on every day.",
    heroImageUrl: null,
    heroImageAlt: null,
    ...emptyPageExtras,
    benefitsHeadline: PRACTICE_SOLUTION_HEADLINES.benefits,
    benefits: [
      {
        title: "Specialized women's health supplies",
        description:
          "Curated products for OB/GYN workflows, from routine exams to specialized procedures.",
      },
      {
        title: "Cost transparency",
        description:
          "Clear B2B pricing so your clinic can forecast supply spend with confidence.",
      },
      {
        title: "Inventory optimization",
        description:
          "Keep critical SKUs available without overstocking — we help you order what you actually use.",
      },
    ],
    productsHeadline: PRACTICE_SOLUTION_HEADLINES.products,
    productCollections: [],
    products: [],
    testimonialsHeadline: PRACTICE_SOLUTION_HEADLINES.testimonials,
    testimonials: sharedTestimonials,
  },
  {
    title: "SUD Solutions",
    slug: "sud-solutions",
    eyebrow: "Substance Use Disorder Solutions",
    headline: "Reliable supplies for treatment and recovery programs",
    description:
      "Support your SUD clinic or treatment center with dependable medical supplies, transparent pricing, and account support that understands regulated care environments.",
    heroImageUrl: null,
    heroImageAlt: null,
    ...emptyPageExtras,
    benefitsHeadline: PRACTICE_SOLUTION_HEADLINES.benefits,
    benefits: [
      {
        title: "Program-ready supply bundles",
        description:
          "Core consumables and clinical products aligned to common SUD treatment workflows.",
      },
      {
        title: "Consistent fulfillment",
        description:
          "Reliable delivery schedules so your staff can focus on patients, not procurement fires.",
      },
      {
        title: "Dedicated account support",
        description:
          "A single point of contact who knows your formulary and reorder patterns.",
      },
    ],
    productsHeadline: PRACTICE_SOLUTION_HEADLINES.products,
    productCollections: [],
    products: [],
    testimonialsHeadline: PRACTICE_SOLUTION_HEADLINES.testimonials,
    testimonials: sharedTestimonials,
  },
  {
    title: "Assisted Living Solutions",
    slug: "assisted-living-solutions",
    eyebrow: "Assisted Living Solutions",
    headline: "Medical supplies for residential care communities",
    description:
      "Equip your assisted living facility with the everyday medical and care supplies needed to keep residents safe, comfortable, and well supported.",
    heroImageUrl: null,
    heroImageAlt: null,
    ...emptyPageExtras,
    benefitsHeadline: PRACTICE_SOLUTION_HEADLINES.benefits,
    benefits: [
      {
        title: "Resident-care essentials",
        description:
          "Daily-use products for nursing stations, treatment rooms, and resident care plans.",
      },
      {
        title: "Multi-location ordering",
        description:
          "Support centralized procurement across buildings and care units.",
      },
      {
        title: "Predictable pricing",
        description:
          "Wholesale rates that help facilities manage per-resident supply costs.",
      },
    ],
    productsHeadline: PRACTICE_SOLUTION_HEADLINES.products,
    productCollections: [],
    products: [],
    testimonialsHeadline: PRACTICE_SOLUTION_HEADLINES.testimonials,
    testimonials: sharedTestimonials,
  },
  {
    title: "Concierge Medical Solutions",
    slug: "concierge-medical-solutions",
    eyebrow: "Concierge Medical Solutions",
    headline: "Premium supplies for boutique and concierge practices",
    description:
      "High-touch care deserves high-quality supplies. We support concierge and membership-based practices with curated products and responsive fulfillment.",
    heroImageUrl: null,
    heroImageAlt: null,
    ...emptyPageExtras,
    benefitsHeadline: PRACTICE_SOLUTION_HEADLINES.benefits,
    benefits: [
      {
        title: "Curated product selection",
        description:
          "Quality-forward supplies that match the expectations of premium patient experiences.",
      },
      {
        title: "Flexible order sizes",
        description:
          "From boutique volumes to growing multi-provider groups, scale without switching vendors.",
      },
      {
        title: "Responsive support",
        description:
          "Fast answers and fast shipping when your practice runs on white-glove service.",
      },
    ],
    productsHeadline: PRACTICE_SOLUTION_HEADLINES.products,
    productCollections: [],
    products: [],
    testimonialsHeadline: PRACTICE_SOLUTION_HEADLINES.testimonials,
    testimonials: sharedTestimonials,
  },
  {
    title: "Laboratory Solutions",
    slug: "laboratory-solutions",
    eyebrow: "Laboratory Solutions",
    headline: "Clinical lab supplies with procurement you can trust",
    description:
      "Support draw sites, processing labs, and point-of-care testing with reliable consumables, collection supplies, and the SKUs your lab team orders repeatedly.",
    heroImageUrl: null,
    heroImageAlt: null,
    ...emptyPageExtras,
    benefitsHeadline: PRACTICE_SOLUTION_HEADLINES.benefits,
    benefits: [
      {
        title: "Lab workflow coverage",
        description:
          "Collection, processing, and disposal products aligned to common laboratory operations.",
      },
      {
        title: "SKU depth",
        description:
          "Access a broad catalog so technicians spend less time hunting alternate vendors.",
      },
      {
        title: "Operational reliability",
        description:
          "Consistent stock on high-velocity items to prevent downtime in specimen processing.",
      },
    ],
    productsHeadline: PRACTICE_SOLUTION_HEADLINES.products,
    productCollections: [],
    products: [],
    testimonialsHeadline: PRACTICE_SOLUTION_HEADLINES.testimonials,
    testimonials: sharedTestimonials,
  },
];

export const defaultPracticeSolutionSlugs = defaultPracticeSolutions.map(
  (page) => page.slug,
);

export function getDefaultPracticeSolution(
  slug: string,
): PracticeSolutionPage | null {
  return defaultPracticeSolutions.find((page) => page.slug === slug) ?? null;
}
