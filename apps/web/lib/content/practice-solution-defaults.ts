import type { PracticeSolutionPage } from "@/lib/content/practice-solution-types";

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

const defaultCtas = {
  primaryCta: {
    label: "Browse catalog",
    href: "/products",
  },
  secondaryCta: {
    label: "Talk to our team",
    href: "/contact",
  },
} as const;

/** Static fallback heroes under /public — CMS upload overrides when present. */
function practiceHero(slug: string, alt: string) {
  return {
    heroImageUrl: `/images/practices/${slug}.jpg`,
    heroImageAlt: alt,
  } as const;
}

/**
 * Product collections resolve by categorySlug (seed links category; page hydrate
 * falls back to slug when CMS category is empty). Kit product SKUs remain a
 * follow-up when a SKU lookup helper exists:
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
      "Stock bacteriostatic water, saline and LR bags, catheters, start kits, and injectables consumables from one wholesale catalog. Built for multi-site IV suites and wellness practices that reorder the same SKUs every week.",
    ...practiceHero(
      "peptides-iv-solutions",
      "IV therapy supplies organized on a clinic counter with fluid bags, vials, and sterile start kits",
    ),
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
          "Multi-dose bacteriostatic water and related diluents clinics reorder for reconstitution workflows. Search by name or SKU, or ask account support for preferred manufacturers.",
        products: [],
      },
      {
        title: "IV fluids & flush supplies",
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
      "Wholesale IV therapy supplies for clinics: bacteriostatic water, saline, catheters, start kits, and needles. Transparent B2B pricing.",
    seoFocusKeyword: "iv therapy supplies wholesale",
  },
  {
    title: "Urgent Care Solutions",
    slug: "urgent-care-solutions",
    eyebrow: "Urgent care",
    headline: "Medical supplies for high-throughput urgent care",
    description:
      "Keep exam rooms and POC stations stocked with gloves, diagnostics, wound care, and procedure consumables. Built for multi-site urgent care groups that need fast reorders and predictable wholesale pricing.",
    ...practiceHero(
      "urgent-care-solutions",
      "Urgent care exam room with glove boxes, wound care, and procedure supplies ready for high-volume visits",
    ),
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
          "Nitrile gloves, CLIA-waived POC tests, wound care, and procedure disposables aligned to busy urgent care workflows.",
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
          "Underpads, table paper, disinfectant wipes, and related supplies that keep rooms ready between patients.",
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
        categorySlug: "protective-apparel",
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
    seoTitle: "Urgent Care Medical Supplies | Total Health Supply",
    seoDescription:
      "Urgent care medical supplies for multi-site clinics: gloves, POC kits, wound care, needles, and procedure consumables. Wholesale pricing.",
    seoFocusKeyword: "urgent care medical supplies distributor",
  },
  {
    title: "MedSPA Solutions",
    slug: "medspa-solutions",
    eyebrow: "Medical spa",
    headline: "Medical spa supplies with wholesale clarity",
    description:
      "From procedure-room needles and syringes to IV suite consumables and sharps control, equip your aesthetic practice with a catalog built for daily restocks and transparent B2B pricing.",
    ...practiceHero(
      "medspa-solutions",
      "Medical spa procedure room with injectables tray, needles, syringes, and IV drip supplies",
    ),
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
          "When your medspa offers drips or peptide protocols, stock BAC water, IV fluid bags and flush supplies, catheters, and start kits without splitting vendors.",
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
          "Core disposables for a medspa IV suite — catheters, start kits, IV fluid bags and flush supplies, and sharps containers.",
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
          "Sharps disposal containers and related medication-delivery disposal products for procedure-room turnover.",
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
          "Yes. Many medspas stock needles, syringes, and prep supplies alongside IV start kits, fluid bags, flush supplies, and bacteriostatic water. Use this page's collections or search by SKU.",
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
      "Medical spa supplies wholesale: needles, syringes, IV suite supplies, bacteriostatic water, gloves, and sharps. Transparent B2B pricing.",
    seoFocusKeyword: "medical spa supplies wholesale",
  },
  {
    title: "SUD Solutions",
    slug: "sud-solutions",
    eyebrow: "Substance Use Disorder Solutions",
    headline: "Substance use clinic supplies you can reorder with confidence",
    description:
      "Support outpatient, residential, and MAT-adjacent programs with dependable substance use clinic supplies — drug screens, specimen collection, exam-room consumables, and the reorder cadence treatment teams need.",
    ...practiceHero(
      "sud-solutions",
      "Substance use clinic nursing station with urine drug screen cups, specimen bags, and exam-room consumables",
    ),
    ...defaultCtas,
    whoItsForHeadline: PRACTICE_SOLUTION_HEADLINES.whoItsFor,
    whoItsFor: [
      { text: "Outpatient SUD and behavioral health clinics" },
      { text: "Residential and intensive outpatient programs" },
      { text: "Toxicology and compliance testing sites" },
      { text: "Multi-location recovery networks with shared formulary" },
    ],
    benefitsHeadline: PRACTICE_SOLUTION_HEADLINES.benefits,
    benefits: [
      {
        title: "Program-ready consumables",
        description:
          "Core SKUs aligned to intake screening, specimen collection, and day-to-day clinical workflows — not a generic hospital catalog dump.",
      },
      {
        title: "Consistent fulfillment",
        description:
          "Reliable delivery on high-velocity items so counseling and clinical schedules stay on track.",
      },
      {
        title: "Account support that learns your formulary",
        description:
          "A single point of contact who knows your reorder patterns across sites and program types.",
      },
    ],
    kitsHeadline: PRACTICE_SOLUTION_HEADLINES.kits,
    kits: [
      {
        title: "Intake & urine drug screen kit",
        description:
          "Cups, gloves, specimen labels, and related consumables for high-volume urine drug test workflows.",
        products: [],
      },
      {
        title: "Exam room restock kit",
        description:
          "Gloves, alcohol prep, bandages, underpads, and sharps control for routine clinical visits.",
        products: [],
      },
      {
        title: "Specimen collection & transport kit",
        description:
          "Collection supplies and packaging essentials for chain-of-custody friendly specimen handling.",
        products: [],
      },
      {
        title: "Residential first-aid & wound care kit",
        description:
          "Basic wound care and nursing-station disposables common in residential treatment settings.",
        products: [],
      },
    ],
    productsHeadline: PRACTICE_SOLUTION_HEADLINES.products,
    productCollections: [
      {
        _key: "drug-screens",
        title: "Drug Screens & Toxicology",
        categoryId: null,
        categorySlug: "drug-testing",
        products: [],
      },
      {
        _key: "specimen",
        title: "Specimen Collection",
        categoryId: null,
        categorySlug: "specimen-collection",
        products: [],
      },
      {
        _key: "gloves-ppe",
        title: "Gloves & PPE",
        categoryId: null,
        categorySlug: "exam-gloves",
        products: [],
      },
      {
        _key: "wound-care",
        title: "Wound Care & Nursing Essentials",
        categoryId: null,
        categorySlug: "wound-care",
        products: [],
      },
    ],
    products: [],
    faqsHeadline: PRACTICE_SOLUTION_HEADLINES.faqs,
    faqs: [
      {
        question: "Do you carry urine drug test cups wholesale?",
        answer:
          "Yes. We stock drug screen and specimen-collection supplies commonly used in substance use and recovery programs. Search the catalog by product name or contact us to align SKUs to your formulary.",
      },
      {
        question: "Can multi-site SUD programs order under one account?",
        answer:
          "Yes. We support centralized procurement across locations with shared pricing and account support that understands multi-site reorder patterns.",
      },
      {
        question: "How quickly can we restock high-volume screening supplies?",
        answer:
          "Fast-moving cups, gloves, and collection consumables are prioritized for reliable fulfillment. Contact us if you need a standing reorder plan.",
      },
      {
        question: "Is this only for residential treatment centers?",
        answer:
          "No. We support outpatient clinics, IOP/PHP programs, toxicology draw sites, and residential facilities with the same wholesale catalog and account model.",
      },
    ],
    testimonialsHeadline: PRACTICE_SOLUTION_HEADLINES.testimonials,
    testimonials: sharedTestimonials,
    seoTitle: "SUD Clinic Supplies | Total Health Supply",
    seoDescription:
      "Substance use clinic supplies — urine drug test cups, specimen collection, exam-room consumables, and wholesale restock for treatment programs.",
  },
  {
    title: "Direct Primary Care Solutions",
    slug: "direct-primary-care-solutions",
    eyebrow: "Direct Primary Care Solutions",
    headline: "Direct primary care medical supplies for lean, member-focused practices",
    description:
      "Stock exam rooms, in-office labs, and minor procedures without enterprise-hospital overhead. Transparent wholesale pricing and practical kit lists built for small-practice medical wholesale needs.",
    ...practiceHero(
      "direct-primary-care-solutions",
      "Direct primary care exam room with phlebotomy tray, gloves, and everyday visit supplies",
    ),
    ...defaultCtas,
    whoItsForHeadline: PRACTICE_SOLUTION_HEADLINES.whoItsFor,
    whoItsFor: [
      { text: "Direct primary care (DPC) and membership-based practices" },
      { text: "Solo and small-group family medicine clinics" },
      { text: "Concierge-adjacent primary care with in-office procedures" },
      { text: "Growing DPC networks standardizing exam-room inventory" },
    ],
    benefitsHeadline: PRACTICE_SOLUTION_HEADLINES.benefits,
    benefits: [
      {
        title: "Right-sized ordering",
        description:
          "Clinic-scale quantities suited to membership panels — order what your practice uses and reorder as your panel grows.",
      },
      {
        title: "Exam room + procedure coverage",
        description:
          "From gloves and syringes to phlebotomy and minor-procedure disposables, cover the full DPC visit workflow.",
      },
      {
        title: "Predictable B2B pricing",
        description:
          "Clear wholesale rates so you can forecast per-member supply cost as your panel grows.",
      },
    ],
    kitsHeadline: PRACTICE_SOLUTION_HEADLINES.kits,
    kits: [
      {
        title: "Exam room starter kit",
        description:
          "Gloves, table paper, alcohol prep, bandages, and everyday disposables for primary care visits.",
        products: [],
      },
      {
        title: "In-office phlebotomy kit",
        description:
          "Needles, tubes, tourniquets, gauze, and sharps control for routine blood draws.",
        products: [],
      },
      {
        title: "Minor procedure tray kit",
        description:
          "Syringes, local prep supplies, dressings, and sterile disposables for office procedures.",
        products: [],
      },
      {
        title: "PPE & infection-control restock",
        description:
          "Nitrile gloves, masks, surface-care consumables, and hand-hygiene essentials for continuous clinic readiness.",
        products: [],
      },
    ],
    productsHeadline: PRACTICE_SOLUTION_HEADLINES.products,
    productCollections: [
      {
        _key: "exam-room",
        title: "Exam Room Essentials",
        categoryId: null,
        categorySlug: "bandages",
        products: [],
      },
      {
        _key: "needles-syringes",
        title: "Needles & Syringes",
        categoryId: null,
        categorySlug: "needles-syringes",
        products: [],
      },
      {
        _key: "phlebotomy",
        title: "Phlebotomy & Lab Draw",
        categoryId: null,
        categorySlug: "blood-collection",
        products: [],
      },
      {
        _key: "ppe",
        title: "Gloves & PPE",
        categoryId: null,
        categorySlug: "exam-gloves",
        products: [],
      },
    ],
    products: [],
    faqsHeadline: PRACTICE_SOLUTION_HEADLINES.faqs,
    faqs: [
      {
        question: "Do you support small practice medical wholesale accounts?",
        answer:
          "Yes. Direct primary care and small-group clinics can open practice accounts for transparent B2B pricing on the full catalog. Contact us to get started.",
      },
      {
        question: "Can we order low volumes as a solo DPC practice?",
        answer:
          "Yes. Our catalog supports clinic-scale quantities for solo and small-group DPC practices. Order what your panel needs and reorder as membership grows — contact us about account setup.",
      },
      {
        question: "Do you carry supplies for in-office labs and procedures?",
        answer:
          "We stock phlebotomy, minor-procedure, and exam-room consumables commonly used in primary care. Search by SKU or product name, or ask our team for kit recommendations.",
      },
      {
        question: "How do multi-provider DPC groups standardize inventory?",
        answer:
          "Share a formulary with your account contact and we can help align SKUs across locations so every exam room stocks the same core set.",
      },
    ],
    testimonialsHeadline: PRACTICE_SOLUTION_HEADLINES.testimonials,
    testimonials: sharedTestimonials,
    seoTitle: "Direct Primary Care Supplies | Total Health Supply",
    seoDescription:
      "Direct primary care medical supplies for DPC and small practices — exam room, phlebotomy, and procedure consumables with wholesale pricing.",
  },
  {
    title: "OBGYN Solutions",
    slug: "obgyn-solutions",
    eyebrow: "OBGYN Clinic Solutions",
    headline: "OBGYN clinic supplies for women's health workflows",
    description:
      "Equip obstetrics, gynecology, and women's health clinics with exam-room essentials, procedure disposables, and the reorders your team depends on every day — with clear B2B pricing.",
    ...practiceHero(
      "obgyn-solutions",
      "OBGYN exam room prepared with drapes, specimen collection supplies, and women's health consumables",
    ),
    ...defaultCtas,
    whoItsForHeadline: PRACTICE_SOLUTION_HEADLINES.whoItsFor,
    whoItsFor: [
      { text: "OB/GYN private practices and women's health clinics" },
      { text: "Prenatal and postpartum care teams" },
      { text: "Gyn procedure suites and in-office LEEP/colposcopy rooms" },
      { text: "Multi-provider women's health groups standardizing supply lists" },
    ],
    benefitsHeadline: PRACTICE_SOLUTION_HEADLINES.benefits,
    benefits: [
      {
        title: "Workflow-aligned inventory",
        description:
          "Products mapped to routine exams, prenatal visits, and office procedures — not a one-size-fits-all hospital pack.",
      },
      {
        title: "Cost transparency",
        description:
          "Clear wholesale pricing so your clinic can forecast supply spend by visit type.",
      },
      {
        title: "Fewer stockouts on critical SKUs",
        description:
          "Keep high-use exam and specimen supplies available without over-ordering deep inventory.",
      },
    ],
    kitsHeadline: PRACTICE_SOLUTION_HEADLINES.kits,
    kits: [
      {
        title: "Gyn exam room kit",
        description:
          "Gloves, table paper, exam drapes, lubricant, collection swabs, and related gyn exam disposables.",
        products: [],
      },
      {
        title: "Prenatal visit restock kit",
        description:
          "Specimen cups, gloves, alcohol prep, bandages, and common prenatal-visit disposables.",
        products: [],
      },
      {
        title: "Office procedure kit",
        description:
          "Syringes, prep pads, dressings, and sterile disposables for common in-office gyn procedures.",
        products: [],
      },
      {
        title: "Specimen & POC collection kit",
        description:
          "Collection supplies for cultures, urine, and point-of-care testing commonly run in women's health clinics.",
        products: [],
      },
    ],
    productsHeadline: PRACTICE_SOLUTION_HEADLINES.products,
    productCollections: [
      {
        _key: "exam-room",
        title: "Exam Room Essentials",
        categoryId: null,
        categorySlug: "lubricating-jelly",
        products: [],
      },
      {
        _key: "specimen",
        title: "Specimen Collection",
        categoryId: null,
        categorySlug: "specimen-collection",
        products: [],
      },
      {
        _key: "wound-procedure",
        title: "Procedure & Wound Care",
        categoryId: null,
        categorySlug: "minor-procedure-trays",
        products: [],
      },
      {
        _key: "gloves-ppe",
        title: "Gloves & PPE",
        categoryId: null,
        categorySlug: "exam-gloves",
        products: [],
      },
    ],
    products: [],
    faqsHeadline: PRACTICE_SOLUTION_HEADLINES.faqs,
    faqs: [
      {
        question: "Do you supply women's health clinic medical supplies wholesale?",
        answer:
          "Yes. OB/GYN and women's health practices receive B2B wholesale pricing on exam-room, procedure, and specimen-collection supplies. Contact us to open or confirm an account.",
      },
      {
        question: "Can you help us stock for high-volume prenatal days?",
        answer:
          "We support volume reorders on gloves, specimen cups, and other high-velocity prenatal-visit consumables so clinic schedules stay on track.",
      },
      {
        question: "How do I match SKUs we already use in our procedure rooms?",
        answer:
          "Search by product name or SKU in the catalog, or share your current formulary with our team and we will help map equivalents.",
      },
      {
        question: "Do you only serve hospital-based OB departments?",
        answer:
          "No. We primarily support clinic and outpatient women's health settings — private practices, multi-provider groups, and procedure suites.",
      },
    ],
    testimonialsHeadline: PRACTICE_SOLUTION_HEADLINES.testimonials,
    testimonials: sharedTestimonials,
    seoTitle: "OBGYN Clinic Supplies | Total Health Supply",
    seoDescription:
      "OBGYN clinic supplies for women's health practices — exam room, prenatal, procedure, and specimen consumables with wholesale pricing.",
  },
  {
    title: "Laboratory Solutions",
    slug: "laboratory-solutions",
    eyebrow: "Laboratory Solutions",
    headline: "Phlebotomy supplies wholesale for draw sites and clinical labs",
    description:
      "Support blood collection, specimen processing, and point-of-care testing with reliable phlebotomy and lab consumables — tubes, needles, PPE, and the SKUs your lab team reorders weekly.",
    ...practiceHero(
      "laboratory-solutions",
      "Phlebotomy draw station with color-coded blood collection tubes, needles, and a sharps container",
    ),
    ...defaultCtas,
    whoItsForHeadline: PRACTICE_SOLUTION_HEADLINES.whoItsFor,
    whoItsFor: [
      { text: "Independent and hospital-affiliated draw sites" },
      { text: "Physician office labs and in-clinic phlebotomy" },
      { text: "Reference and processing labs restocking high-velocity SKUs" },
      { text: "Multi-site networks standardizing collection supplies" },
    ],
    benefitsHeadline: PRACTICE_SOLUTION_HEADLINES.benefits,
    benefits: [
      {
        title: "Collection-to-disposal coverage",
        description:
          "Phlebotomy, processing, PPE, and sharps products aligned to everyday laboratory operations.",
      },
      {
        title: "SKU depth without vendor hopping",
        description:
          "A broad catalog so techs spend less time chasing alternate suppliers for common tubes and needles.",
      },
      {
        title: "Operational reliability",
        description:
          "Consistent stock on high-velocity items to prevent downtime in specimen collection and processing.",
      },
    ],
    kitsHeadline: PRACTICE_SOLUTION_HEADLINES.kits,
    kits: [
      {
        title: "Phlebotomy station kit",
        description:
          "Needles, holders, tubes, tourniquets, gauze, tape, and sharps control for high-volume draw benches.",
        products: [],
      },
      {
        title: "Specimen transport kit",
        description:
          "Bags, labels, and packaging consumables for moving samples from draw site to processing.",
        products: [],
      },
      {
        title: "Point-of-care testing kit",
        description:
          "Gloves, collection aids, and disposables that support common CLIA-waived and POC workflows.",
        products: [],
      },
      {
        title: "Lab PPE & safety kit",
        description:
          "Nitrile gloves, sharps containers, and infection-control essentials for bench and draw-room safety.",
        products: [],
      },
    ],
    productsHeadline: PRACTICE_SOLUTION_HEADLINES.products,
    productCollections: [
      {
        _key: "phlebotomy",
        title: "Phlebotomy & Blood Collection",
        categoryId: null,
        categorySlug: "blood-collection",
        products: [],
      },
      {
        _key: "lab-consumables",
        title: "Lab Consumables",
        categoryId: null,
        categorySlug: "lab-supplies",
        products: [],
      },
      {
        _key: "ppe",
        title: "Gloves & PPE",
        categoryId: null,
        categorySlug: "exam-gloves",
        products: [],
      },
      {
        _key: "sharps",
        title: "Sharps Disposal",
        categoryId: null,
        categorySlug: "sharps-disposal-containers",
        products: [],
      },
    ],
    products: [],
    faqsHeadline: PRACTICE_SOLUTION_HEADLINES.faqs,
    faqs: [
      {
        question: "Do you offer phlebotomy supplies wholesale?",
        answer:
          "Yes. Account holders receive B2B wholesale pricing on blood collection tubes for clinic draw sites, plus needles, holders, and related consumables. Contact us to set up or confirm your lab account.",
      },
      {
        question: "Can draw sites and processing labs share one account?",
        answer:
          "Yes. Multi-site networks can order under shared pricing with account support that understands collection vs. processing reorder patterns.",
      },
      {
        question: "How do we avoid stockouts on high-velocity tubes and needles?",
        answer:
          "Share your top SKUs with our team. We prioritize consistent fulfillment on fast-moving phlebotomy items and can help plan standing reorders.",
      },
      {
        question: "Do you only serve large reference laboratories?",
        answer:
          "No. We support physician office labs, independent draw sites, and larger processing labs with the same catalog and wholesale model.",
      },
    ],
    testimonialsHeadline: PRACTICE_SOLUTION_HEADLINES.testimonials,
    testimonials: sharedTestimonials,
    seoTitle: "Lab & Phlebotomy Supplies | Total Health Supply",
    seoDescription:
      "Phlebotomy supplies wholesale for draw sites and clinical labs — blood collection tubes, specimen handling, PPE, and reliable restock.",
  },
  {
    title: "Assisted Living Solutions",
    slug: "assisted-living-solutions",
    eyebrow: "Assisted Living Solutions",
    headline: "Medical supplies for residential care communities",
    description:
      "Equip your assisted living facility with the everyday medical and care supplies needed to keep residents safe, comfortable, and well supported.",
    ...practiceHero(
      "assisted-living-solutions",
      "Assisted living nursing station stocked with gloves, underpads, and wound-care supplies",
    ),
    ...defaultCtas,
    whoItsForHeadline: PRACTICE_SOLUTION_HEADLINES.whoItsFor,
    whoItsFor: [
      { text: "Assisted living and memory-care communities" },
      { text: "Nursing stations and treatment rooms in residential settings" },
      { text: "Multi-building operators centralizing procurement" },
    ],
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
    kitsHeadline: PRACTICE_SOLUTION_HEADLINES.kits,
    kits: [
      {
        title: "Nursing station restock kit",
        description:
          "Gloves, underpads, basic wound care, and high-use nursing station disposables.",
        products: [],
      },
    ],
    productsHeadline: PRACTICE_SOLUTION_HEADLINES.products,
    productCollections: [
      {
        _key: "gloves-ppe",
        title: "Gloves & PPE",
        categoryId: null,
        categorySlug: "exam-gloves",
        products: [],
      },
      {
        _key: "wound-care",
        title: "Wound Care",
        categoryId: null,
        categorySlug: "wound-care",
        products: [],
      },
      {
        _key: "nursing",
        title: "Nursing Essentials",
        categoryId: null,
        categorySlug: "underpads",
        products: [],
      },
    ],
    products: [],
    faqsHeadline: PRACTICE_SOLUTION_HEADLINES.faqs,
    faqs: [
      {
        question: "Can assisted living communities open a wholesale account?",
        answer:
          "Yes. Residential care facilities can set up practice accounts for B2B pricing on gloves, wound care, and everyday nursing supplies. Contact us to get started.",
      },
      {
        question: "Do you support multi-building operators?",
        answer:
          "Yes. We help operators standardize SKUs and order across locations under shared account support.",
      },
      {
        question: "What supplies do facilities order most often?",
        answer:
          "Common reorders include nitrile gloves, underpads, basic wound care, and nursing-station consumables. Search the catalog or ask us for a starter list.",
      },
      {
        question: "How do we reorder the same SKUs each month?",
        answer:
          "Save product links, reorder from order history once signed in, or share a standing list with your account contact for faster replenishment.",
      },
    ],
    testimonialsHeadline: PRACTICE_SOLUTION_HEADLINES.testimonials,
    testimonials: sharedTestimonials,
    seoTitle: "Assisted Living Medical Supplies | Total Health Supply",
    seoDescription:
      "Medical supplies for assisted living communities — nursing station essentials, gloves, wound care, and multi-location wholesale ordering.",
  },
  {
    title: "Concierge Medical Solutions",
    slug: "concierge-medical-solutions",
    eyebrow: "Concierge Medical Solutions",
    headline: "Premium supplies for boutique and concierge practices",
    description:
      "High-touch care deserves high-quality supplies. We support concierge and membership-based practices with curated products and responsive fulfillment.",
    ...practiceHero(
      "concierge-medical-solutions",
      "Boutique concierge exam room with refined cabinetry and premium procedure supplies ready for visits",
    ),
    ...defaultCtas,
    whoItsForHeadline: PRACTICE_SOLUTION_HEADLINES.whoItsFor,
    whoItsFor: [
      { text: "Concierge and membership-based medical practices" },
      { text: "Boutique primary care and executive health clinics" },
      { text: "Small multi-provider groups prioritizing patient experience" },
    ],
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
    kitsHeadline: PRACTICE_SOLUTION_HEADLINES.kits,
    kits: [
      {
        title: "Concierge exam room kit",
        description:
          "Exam-room disposables, gloves, and procedure basics sized for boutique visit volumes.",
        products: [],
      },
    ],
    productsHeadline: PRACTICE_SOLUTION_HEADLINES.products,
    productCollections: [
      {
        _key: "exam-room",
        title: "Exam Room Essentials",
        categoryId: null,
        categorySlug: "bandages",
        products: [],
      },
      {
        _key: "ppe",
        title: "Gloves & PPE",
        categoryId: null,
        categorySlug: "exam-gloves",
        products: [],
      },
      {
        _key: "procedure",
        title: "Procedure Basics",
        categoryId: null,
        categorySlug: "needles-syringes",
        products: [],
      },
    ],
    products: [],
    faqsHeadline: PRACTICE_SOLUTION_HEADLINES.faqs,
    faqs: [
      {
        question: "Do concierge practices qualify for wholesale pricing?",
        answer:
          "Yes. Membership and concierge clinics can open accounts for transparent B2B pricing. Contact us to confirm eligibility and set up access.",
      },
      {
        question: "Can we order smaller quantities than large clinics?",
        answer:
          "Yes. Order sizes that fit boutique volumes are available — contact us about account setup and typical restock patterns for smaller panels.",
      },
      {
        question: "How quickly can you help with an urgent restock?",
        answer:
          "Reach our team via the contact page. Account support prioritizes time-sensitive reorders for practices that run tight, high-touch schedules.",
      },
      {
        question: "Is the catalog different for concierge vs. standard primary care?",
        answer:
          "You shop the same full catalog. What differs is kit guidance and account support tailored to boutique volumes and service standards.",
      },
    ],
    testimonialsHeadline: PRACTICE_SOLUTION_HEADLINES.testimonials,
    testimonials: sharedTestimonials,
    seoTitle: "Concierge Practice Supplies | Total Health Supply",
    seoDescription:
      "Medical supplies for concierge and boutique practices — exam-room essentials, flexible order sizes, and responsive wholesale support.",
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
