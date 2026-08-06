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

/**
 * Kit product SKUs (resolve by SKU at seed/import when a lookup helper exists):
 * IV: BAC, PFI 00409397703, BBR L7500/L7501, BEC 306545, BEC 381444, MCK 25-5862
 * UC: IHC 173200 (Pulse LOGIC nitrile), GER 73025 / PRE-STA-25 (Strep A), underpads, gauze
 * MedSPA: Eclipse/Exel needles, PrecisionGlide, BAC water, sharps containers
 */
export const defaultPracticeSolutions: PracticeSolutionPage[] = [
  {
    title: "Peptides & IV Solutions",
    slug: "peptides-iv-solutions",
    eyebrow: "IV therapy & wellness",
    headline: "IV therapy supplies for hydration and peptide clinics",
    description:
      "Stock bacteriostatic water, saline and LR bags, catheters, start kits, and injectables path consumables from one wholesale catalog. Built for multi-site IV suites and wellness practices that reorder the same SKUs every week.",
    heroImageUrl: null,
    heroImageAlt: null,
    primaryCta: {
      label: "Browse IV supplies",
      href: "/products",
    },
    secondaryCta: {
      label: "Talk to our team",
      href: "/contact",
    },
    whoItsForHeadline: PRACTICE_SOLUTION_HEADLINES.whoItsFor,
    whoItsFor: [
      { text: "IV hydration and mobile drip services" },
      { text: "Peptide and wellness clinics with dedicated infusion rooms" },
      { text: "Multi-site groups standardizing BAC water, fluids, and start kits" },
      { text: "Medspas and aesthetic practices adding IV therapy menus" },
    ],
    benefitsHeadline: PRACTICE_SOLUTION_HEADLINES.benefits,
    benefits: [
      {
        title: "Clinic-ready IV catalog",
        description:
          "Bacteriostatic water, 0.9% NaCl and lactated Ringer's bags, PosiFlush syringes, Insyte catheters, extension sets, and start kits in one place.",
      },
      {
        title: "Volume reorders without drama",
        description:
          "Transparent B2B pricing and account support for high-velocity SKUs so infusion schedules are not held up by missing inventory.",
      },
      {
        title: "SKU search that matches how you buy",
        description:
          "Find products by name or SKU across a deep catalog — then reorder the same lines your nurses already trust.",
      },
    ],
    kitsHeadline: PRACTICE_SOLUTION_HEADLINES.kits,
    kits: [
      {
        title: "Bacteriostatic water restock",
        description:
          "Multi-dose BAC water and related diluent options clinics reorder constantly for reconstitution workflows. Wire by SKU at seed (e.g. BAC, Pfizer BAC water 30 mL).",
        products: [],
      },
      {
        title: "IV fluids & flush path",
        description:
          "Normal saline and lactated Ringer's bags plus prefilled saline flush syringes for standard infusion room setups.",
        products: [],
      },
      {
        title: "IV start & access kit",
        description:
          "Sterile start kits, shielded IV catheters, and prep disposables for consistent room turnover between patients.",
        products: [],
      },
      {
        title: "Needles, syringes & sharps",
        description:
          "Safety and conventional needles/syringes plus sharps containers sized for high-volume injectables days.",
        products: [],
      },
      {
        title: "Room PPE & prep",
        description:
          "Nitrile exam gloves, alcohol prep, tourniquets, and other consumables that keep drip rooms turning over cleanly.",
        products: [],
      },
    ],
    productsHeadline: PRACTICE_SOLUTION_HEADLINES.products,
    productCollections: [
      {
        _key: "bac-water",
        title: "Bacteriostatic Water & Diluents",
        categoryId: null,
        categorySlug: "peptides",
        products: [],
      },
      {
        _key: "iv-solutions",
        title: "IV Solutions & Injectables",
        categoryId: null,
        categorySlug: "iv-solutions-injectables",
        products: [],
      },
      {
        _key: "needles",
        title: "Needles, Syringes & IV Catheters",
        categoryId: null,
        categorySlug: "needles-syringes-iv-catherers",
        products: [],
      },
      {
        _key: "iv-setup",
        title: "IV Setup & Prep Supplies",
        categoryId: null,
        categorySlug: "iv-setup-prep-supplies",
        products: [],
      },
      {
        _key: "sharps",
        title: "Sharps Disposal Containers",
        categoryId: null,
        categorySlug: "sharps-disposal-containers",
        products: [],
      },
    ],
    products: [],
    faqsHeadline: PRACTICE_SOLUTION_HEADLINES.faqs,
    faqs: [
      {
        question: "Do you stock bacteriostatic water for clinics?",
        answer:
          "Yes. We carry bacteriostatic water and related diluents commonly ordered by IV and peptide practices. Search by product name or SKU, or contact us if you need help matching a preferred manufacturer.",
      },
      {
        question: "Can multi-site IV groups order under one account?",
        answer:
          "Yes. We support practice accounts with wholesale pricing and dedicated support so locations can standardize on the same fluids, catheters, and start-kit lines.",
      },
      {
        question: "How do I reorder the same IV start kit we used last month?",
        answer:
          "Use site search with the SKU or product name, or open your account order history and buy-again flow once signed in. Account support can also help lock a preferred formulary list.",
      },
      {
        question: "Do you offer wholesale pricing on IV therapy supplies?",
        answer:
          "Account holders receive transparent B2B wholesale pricing on the catalog. Create an account or contact us to confirm practice pricing.",
      },
      {
        question: "What if a high-velocity SKU is temporarily unavailable?",
        answer:
          "Contact our team with the SKU and preferred brand. We will help locate an equivalent in-stock option when available so your infusion schedule stays intact.",
      },
    ],
    testimonialsHeadline: PRACTICE_SOLUTION_HEADLINES.testimonials,
    testimonials: sharedTestimonials,
    seoTitle: "IV Therapy Supplies Wholesale | Total Health Supply",
    seoDescription:
      "Wholesale IV therapy supplies for clinics: bacteriostatic water, saline and LR bags, catheters, start kits, needles, and sharps. Transparent B2B pricing and account support.",
    seoFocusKeyword: "iv therapy supplies wholesale",
  },
  {
    title: "Urgent Care Solutions",
    slug: "urgent-care-solutions",
    eyebrow: "Urgent care",
    headline: "Medical supplies for high-throughput urgent care",
    description:
      "Keep exam rooms and POC stations stocked with gloves, diagnostics, wound care, and procedure consumables. Built for multi-site urgent care groups that need fast reorders and predictable wholesale pricing.",
    heroImageUrl: null,
    heroImageAlt: null,
    primaryCta: {
      label: "Shop the catalog",
      href: "/products",
    },
    secondaryCta: {
      label: "Request account support",
      href: "/contact",
    },
    whoItsForHeadline: PRACTICE_SOLUTION_HEADLINES.whoItsFor,
    whoItsFor: [
      { text: "Multi-site urgent care and walk-in clinic networks" },
      { text: "Occupational medicine and after-hours clinics" },
      { text: "Materials managers standardizing PPE and POC test kits" },
      { text: "Independent urgent cares that need a single wholesale partner" },
    ],
    benefitsHeadline: PRACTICE_SOLUTION_HEADLINES.benefits,
    benefits: [
      {
        title: "Throughput-minded inventory",
        description:
          "Nitrile gloves, CLIA-waived POC tests, wound care, and procedure disposables aligned to busy urgent care workflows — not hospital-only SKUs you will never use.",
      },
      {
        title: "Distributor reliability for multi-site groups",
        description:
          "Reorder the same lines across locations with transparent pricing and a team that understands formulary standardization.",
      },
      {
        title: "Find the SKU, order, move on",
        description:
          "Search by product name or SKU across a deep catalog so procurement staff spend less time chasing vendor portals.",
      },
    ],
    kitsHeadline: PRACTICE_SOLUTION_HEADLINES.kits,
    kits: [
      {
        title: "Exam room PPE restock",
        description:
          "Nitrile exam gloves (including high-volume box counts), gowns, and basic protective apparel for front-line rooms.",
        products: [],
      },
      {
        title: "POC diagnostics tray",
        description:
          "Common CLIA-waived lines urgent cares reorder often — Strep A, pregnancy, and other rapid antigen kits. Confirm current availability by SKU.",
        products: [],
      },
      {
        title: "Wound care & dressings",
        description:
          "Gauze, bandages, cohesive wraps, and related consumables for laceration and minor injury visits.",
        products: [],
      },
      {
        title: "Procedure & injection supplies",
        description:
          "Needles, syringes, alcohol prep, and sharps containers for injection and minor procedure stations.",
        products: [],
      },
      {
        title: "Room turnover essentials",
        description:
          "Underpads, table paper, disinfectants-path consumables, and other items that keep rooms ready between patients.",
        products: [],
      },
    ],
    productsHeadline: PRACTICE_SOLUTION_HEADLINES.products,
    productCollections: [
      {
        _key: "gloves",
        title: "Exam Gloves",
        categoryId: null,
        categorySlug: "exam-gloves",
        products: [],
      },
      {
        _key: "ppe",
        title: "PPE & Protective Apparel",
        categoryId: null,
        categorySlug: "medical-consumables-ppe",
        products: [],
      },
      {
        _key: "wound",
        title: "Wound Care & Bandages",
        categoryId: null,
        categorySlug: "bandages",
        products: [],
      },
      {
        _key: "needles",
        title: "Needles & Syringes",
        categoryId: null,
        categorySlug: "needles-syringes",
        products: [],
      },
      {
        _key: "procedure",
        title: "Minor Procedure Trays",
        categoryId: null,
        categorySlug: "minor-procedure-trays",
        products: [],
      },
    ],
    products: [],
    faqsHeadline: PRACTICE_SOLUTION_HEADLINES.faqs,
    faqs: [
      {
        question: "Are you a medical supplies distributor for urgent care chains?",
        answer:
          "Yes. We support single-site and multi-location urgent care groups with wholesale catalog access, account support, and reorders on high-velocity PPE, diagnostics, and procedure supplies.",
      },
      {
        question: "Do you carry CLIA-waived test kits?",
        answer:
          "We stock a range of point-of-care diagnostic kits commonly used in urgent care. Search the catalog or contact us with the test type and preferred brand so we can confirm current availability.",
      },
      {
        question: "Can each location order against a shared formulary?",
        answer:
          "Practice accounts can standardize preferred SKUs. Your materials team can share product lists with sites, and our support team can help keep naming and packaging consistent across locations.",
      },
      {
        question: "How fast can we set up a new urgent care account?",
        answer:
          "Start with sign-up or contact us. Once the practice account is in place, your team can browse the catalog, place orders online, and reach account support for volume or specialty items.",
      },
      {
        question: "What if we need gloves or tests before a busy weekend?",
        answer:
          "Check stock status on the product page when available, place the order as soon as you can, and contact support for help prioritizing high-need lines. Lead times vary by item and inventory.",
      },
    ],
    testimonialsHeadline: PRACTICE_SOLUTION_HEADLINES.testimonials,
    testimonials: sharedTestimonials,
    seoTitle: "Urgent Care Medical Supplies Distributor | Total Health Supply",
    seoDescription:
      "Urgent care medical supplies for multi-site clinics: gloves, CLIA-waived POC kits, wound care, needles, and procedure consumables. Wholesale pricing and account support.",
    seoFocusKeyword: "urgent care medical supplies distributor",
  },
  {
    title: "MedSPA Solutions",
    slug: "medspa-solutions",
    eyebrow: "Medical spa",
    headline: "Medical spa supplies with wholesale clarity",
    description:
      "From procedure-room needles and syringes to IV suite consumables and sharps control, equip your aesthetic practice with a catalog built for daily restocks — transparent B2B pricing, not spa-catalog fluff.",
    heroImageUrl: null,
    heroImageAlt: null,
    primaryCta: {
      label: "Browse medspa supplies",
      href: "/products",
    },
    secondaryCta: {
      label: "Talk to our team",
      href: "/contact",
    },
    whoItsForHeadline: PRACTICE_SOLUTION_HEADLINES.whoItsFor,
    whoItsFor: [
      { text: "Medical spas and aesthetic clinics" },
      { text: "Injectables-focused practices stocking procedure rooms daily" },
      { text: "IV therapy suites attached to medspa or wellness brands" },
      { text: "Growing groups standardizing disposables across locations" },
    ],
    benefitsHeadline: PRACTICE_SOLUTION_HEADLINES.benefits,
    benefits: [
      {
        title: "Procedure-room essentials in one catalog",
        description:
          "Needles, syringes, prep supplies, gloves, and sharps containers your injectables and treatment teams reorder constantly.",
      },
      {
        title: "IV and wellness menu support",
        description:
          "When your medspa offers drips or peptide protocols, stock BAC water, fluids path, catheters, and start kits without splitting vendors.",
      },
      {
        title: "Margin-minded wholesale pricing",
        description:
          "Transparent B2B rates help you control consumable cost per treatment while keeping high-velocity items available.",
      },
    ],
    kitsHeadline: PRACTICE_SOLUTION_HEADLINES.kits,
    kits: [
      {
        title: "Injectables procedure tray",
        description:
          "Safety and conventional needles/syringes, alcohol prep, and gloves sized for high-volume aesthetic injectables days.",
        products: [],
      },
      {
        title: "IV drip room starter kit",
        description:
          "Core disposables for a medspa IV suite — catheters, start kits, fluids path consumables, and sharps control.",
        products: [],
      },
      {
        title: "Diluent & reconstitution restock",
        description:
          "Bacteriostatic water and related diluents practices use alongside peptide and injectables workflows. Confirm SKUs and packaging on product pages.",
        products: [],
      },
      {
        title: "Sharps & room safety",
        description:
          "Sharps disposal containers and related medication-delivery disposal products for compliant room turnover.",
        products: [],
      },
      {
        title: "Daily PPE & prep",
        description:
          "Nitrile exam gloves and prep pads that keep procedure and consult rooms stocked for a full day of appointments.",
        products: [],
      },
    ],
    productsHeadline: PRACTICE_SOLUTION_HEADLINES.products,
    productCollections: [
      {
        _key: "needles",
        title: "Needles, Syringes & IV Catheters",
        categoryId: null,
        categorySlug: "needles-syringes-iv-catherers",
        products: [],
      },
      {
        _key: "iv-solutions",
        title: "IV Solutions & Injectables",
        categoryId: null,
        categorySlug: "iv-solutions-injectables",
        products: [],
      },
      {
        _key: "iv-setup",
        title: "IV Setup & Prep Supplies",
        categoryId: null,
        categorySlug: "iv-setup-prep-supplies",
        products: [],
      },
      {
        _key: "gloves",
        title: "Exam Gloves",
        categoryId: null,
        categorySlug: "exam-gloves",
        products: [],
      },
      {
        _key: "sharps",
        title: "Sharps Disposal Containers",
        categoryId: null,
        categorySlug: "sharps-disposal-containers",
        products: [],
      },
    ],
    products: [],
    faqsHeadline: PRACTICE_SOLUTION_HEADLINES.faqs,
    faqs: [
      {
        question: "Do you offer wholesale pricing for medical spas?",
        answer:
          "Yes. Practice account holders receive transparent B2B wholesale pricing on the catalog. Contact us or sign up to set up or confirm your medspa account.",
      },
      {
        question: "Can you support both injectables rooms and IV suites?",
        answer:
          "Yes. Many medspas stock needles, syringes, and prep supplies alongside IV start kits, fluids path items, and bacteriostatic water. Use this page's collections or search by SKU.",
      },
      {
        question: "How do I match the needles and syringes we already use?",
        answer:
          "Search by product name, gauge, or SKU. If you have a preferred brand (for example Eclipse, Exel, or PrecisionGlide lines), include that in search or ask account support to help locate equivalents.",
      },
      {
        question: "Do you help multi-location medspa groups standardize SKUs?",
        answer:
          "We support accounts that want consistent disposables across sites. Share your preferred list with our team and we will help align product naming and packaging where available.",
      },
      {
        question: "Where should new practices start in the catalog?",
        answer:
          "Start from this page's product collections, browse categories, or create an account so you can save reorder patterns. Contact us if you want a guided first order for procedure-room basics.",
      },
    ],
    testimonialsHeadline: PRACTICE_SOLUTION_HEADLINES.testimonials,
    testimonials: sharedTestimonials,
    seoTitle: "Medical Spa Supplies Wholesale | Total Health Supply",
    seoDescription:
      "Medical spa supplies wholesale: needles, syringes, IV suite consumables, bacteriostatic water, gloves, and sharps. Transparent B2B pricing for aesthetic practices.",
    seoFocusKeyword: "medical spa supplies wholesale",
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
