/**
 * Curated SEO copy for high-traffic product categories.
 * Overlay at query/page time when the CMS description is empty — no DB seed required.
 *
 * Map covers root departments plus selected high-count child categories
 * (e.g. needles-syringes, wound-closure, orthopedic-soft-goods).
 */

export type CategorySeoContent = {
  /** Page intro (roughly 120–180 words; short, factual B2B voice). */
  intro: string;
  /** Meta description (~130–155 characters preferred). */
  metaDescription: string;
};

/**
 * Keyed by category slug as stored in WooCommerce / Payload (`product-categories.slug`).
 */
export const CATEGORY_SEO_CONTENT: Record<string, CategorySeoContent> = {
  "wound-care": {
    intro:
      "Wound care supplies for clinics, hospitals, long-term care, home health, and outpatient centers. This department covers traditional and advanced dressings, gauze, bandages, wraps, wound cleansers, and related products used from first dressing change through ongoing management—including foam, hydrocolloid, alginate, hydrogel, film, and super-absorbent options alongside cohesive wraps and standard gauze.\n\nFacilities use these SKUs for pressure injuries, surgical sites, traumatic wounds, diabetic ulcers, and routine dressing changes. Product cards show pricing and stock status so purchasing and materials management can build standing orders and multi-site replenishment lists. Order the sizes, sterility levels, and pack quantities your floors and clinics use most often.",
    metaDescription:
      "Wound care supplies for clinics and facilities: dressings, gauze, bandages, cleansers, and advanced wound products with clear pricing and stock status.",
  },
  "or-surgery": {
    intro:
      "OR and surgery supplies for perioperative teams, ambulatory surgery centers, hospital surgical services, and procedure suites. Find procedure packs, drapes, instruments, electrosurgery accessories, sterile disposables, staplers, and related OR consumables used from room setup through recovery.\n\nThis department groups items circulating nurses, scrub techs, and materials managers restock often so preference cards stay accurate. Pricing and stock status on each product help plan par levels for high-volume specialties. Review your highest-volume packs first, then fill specialty procedure gaps as service lines grow.",
    metaDescription:
      "OR and surgery supplies for ASCs and hospitals: procedure packs, drapes, instruments, and perioperative consumables with clear pricing and stock status.",
  },
  "nursing-supplies-patient-care": {
    intro:
      "Nursing supplies and patient care products for med-surg units, long-term care, clinics, home health, and outpatient nursing services. This department includes everyday bedside and exam-room items—disposables, hygiene products, patient care accessories, and related consumables that keep shifts running.\n\nCentral supply, nurse managers, and purchasing coordinators use these SKUs for unit stock, admission kits, and routine replenishment. Pricing and stock status support efficient reordering for multi-site organizations. Stock the patient care essentials your staff reaches for every shift without over-ordering low-turn specialty items.",
    metaDescription:
      "Nursing supplies and patient care products for clinics, hospitals, and long-term care—bedside essentials with clear pricing and stock status.",
  },
  diagnostics: {
    intro:
      "Diagnostic supplies and testing products for physician offices, clinics, hospital departments, and outpatient labs. Shop point-of-care testing materials, diagnostic instruments and accessories, reagents, collection-related consumables, and related items used in common clinical workflows.\n\nThis category helps practices maintain inventory for high-frequency tests without splitting orders across specialty catalogs. Match SKUs to your analyzers, CLIA-waived workflows, and physician preferences when protocols require specific brands or formats. Product cards show pricing and stock status so standing orders stay calibrated.",
    metaDescription:
      "Diagnostic and testing supplies for clinics and labs: POC materials, instruments, reagents, and related consumables with clear pricing and stock status.",
  },
  "lab-supplies": {
    intro:
      "Lab supplies for clinical laboratories, physician office labs, outpatient testing sites, and hospital core labs. Source collection supplies, tubes, swabs, lab consumables, filtration products, cold-storage related items, and other materials used in specimen handling and analysis.\n\nLaboratory managers can consolidate routine restocking into one catalog view with SKU-level pricing and stock status. Align purchases with your test menu, analyzer requirements, and quality programs. Standardizing lab supply brands where validated reduces training friction across multi-site laboratory networks.",
    metaDescription:
      "Clinical lab supplies for physician office and hospital labs: collection materials, tubes, swabs, and consumables with clear pricing and stock status.",
  },
  "needles-syringes": {
    intro:
      "Needles and syringes for medication administration, vaccination programs, procedures, irrigation, and clinical draw workflows across ambulatory care, hospitals, long-term care, and specialty practices. This category includes common gauges, lengths, and syringe volumes used in everyday injection and procedural trays.\n\nPurchasing teams can standardize preferred configurations while keeping alternate sizes available for procedure variation. Review pack counts against monthly utilization to control cost without compromising readiness. Product cards show pricing and stock status for high-volume vaccine and injection programs.",
    metaDescription:
      "Needles and syringes for clinics and facilities—standard gauges, volumes, and pack sizes with clear pricing and stock status shown per SKU.",
  },
  "gloves-2": {
    intro:
      "Medical gloves for exam rooms, procedures, surgery, environmental services, and facility-wide infection prevention programs. Shop exam and surgical glove options across materials and sizes used by clinical staff, techs, and support teams.\n\nConsistent glove inventory is essential for PPE compliance and patient contact. Compare brands and pack configurations for exam gloves that turn over quickly; specialty and surgical gloves support procedure-specific requirements. Product cards show pricing and stock status so PPE programs can set par levels by size mix across departments.",
    metaDescription:
      "Exam and surgical gloves for clinical and facility use—sizes and pack options with clear pricing and stock status on each product.",
  },
  pharmacy: {
    intro:
      "Pharmacy-related products and medication support supplies for clinics, facility med rooms, and licensed pharmacy settings. This department groups pharmacy supply items used in medication storage, preparation support, delivery workflows, and related clinical operations.\n\nWork with your formulary, P&T guidance, and compliance requirements when selecting SKUs for stock. Pricing visibility supports budget planning for high-use pharmacy lines. Always follow applicable regulations and facility policy for controlled products and prescription-only items—this category is a purchasing aid, not a substitute for licensed pharmacy judgment.",
    metaDescription:
      "Pharmacy supplies for clinics and facilities—medication-related products and support items with clear SKUs, pricing, and stock status.",
  },
  anesthesia: {
    intro:
      "Anesthesia supplies for OR, PACU, procedural suites, endoscopy, and ambulatory surgery centers. Find airway and circuit-related consumables, masks, filters, heat-moisture exchangers (HMEs), and accessories used by anesthesia providers and perioperative nursing teams.\n\nStandardizing these items helps reduce case delays caused by missing disposables. Materials management can align par levels with surgical volume and service-line mix. Product cards show pricing and stock status for high-turnover circuit and airway products so restock cycles stay predictable.",
    metaDescription:
      "Anesthesia supplies for OR and procedural care: circuits, masks, airway consumables, HMEs, and related products with clear pricing and stock status.",
  },
  apparel: {
    intro:
      "Medical apparel and protective garments for clinical staff, patients, and procedural environments across clinics, hospitals, and outpatient centers. Source gowns, coats, protective apparel, and related wearables used for infection control, patient dignity, and clinical dress standards.\n\nFacilities teams and practice managers use this department when equipping new sites, refreshing worn stock, or aligning multi-location apparel policies. Product cards show pricing, sizes, and stock status so orientation kits and procedure areas stay stocked based on actual issue rates.",
    metaDescription:
      "Medical apparel and protective garments for staff and patients—gowns, coats, and clinical wear with clear pricing and stock status.",
  },
  respiratory: {
    intro:
      "Respiratory care supplies for hospitals, clinics, home care agencies, and pulmonary service lines. Shop oxygen therapy accessories, aerosol therapy products, filters, and related consumables used in airway support and ventilation workflows.\n\nRespiratory therapy departments can restock high-use disposables alongside durable accessories in one place. Match products to your device inventory and patient population—from acute care and step-down units to outpatient pulmonary clinics and home oxygen programs. Product cards show pricing and stock status so standing orders reflect device fleets and seasonal volume.",
    metaDescription:
      "Respiratory care supplies: oxygen and aerosol therapy accessories, filters, and related products with clear pricing and stock status.",
  },
  "durable-medical-equipment-dme": {
    intro:
      "Durable medical equipment (DME) and related products for clinics, care facilities, discharge planning, and home medical equipment programs. This category includes equipment and accessories commonly ordered for mobility, safety, bath support, and longer-term patient needs.\n\nWork with clinical, therapy, and billing teams to select items that fit care plans and documentation requirements. Facilities and HME providers can use SKU-level detail to replace aging assets and maintain loaner pools. Product cards show pricing and stock status so discharge planners can coordinate multi-item orders.",
    metaDescription:
      "Durable medical equipment and accessories for clinics, facilities, and HME programs—equipment SKUs with clear pricing and stock status.",
  },
  "therapy-rehabilitation": {
    intro:
      "Therapy and rehabilitation supplies for physical therapy, occupational therapy, and rehab departments in hospitals, outpatient clinics, and long-term care. Find products used in exercise programs, mobility training, soft-goods support, and recovery protocols across ortho, neuro, and general rehab caseloads.\n\nTherapy managers can restock clinic-used consumables and common rehab tools without splitting orders across specialty catalogs. Product cards show pricing and stock status on high-turnover items—especially wraps, supports, and disposable accessories—so treatment sessions are not delayed by missing supplies.",
    metaDescription:
      "Therapy and rehabilitation supplies for PT/OT clinics and facility rehab programs—products for mobility, recovery, and clinical exercise.",
  },
  "central-sterile": {
    intro:
      "Central sterile and sterile processing supplies for CSSD, OR support, and procedure areas that keep instrument trays turning. Source products used in instrument processing, packaging workflows, sterile storage support, and related infection-prevention steps.\n\nSterile processing departments depend on reliable consumables—wraps, indicators, and processing supplies—to avoid bottlenecks that cascade into case delays. Standardize brands where your IFUs and sterilizer validation allow. Product cards show pricing and stock status so critical processing consumables can be confirmed before peak surgical schedules.",
    metaDescription:
      "Central sterile processing supplies for CSSD and OR support—consumables for instrument processing and sterile workflow with clear stock status.",
  },
  "equipment-furnishings": {
    intro:
      "Medical equipment and furnishings for exam rooms, clinics, procedure spaces, and care facilities. Shop carts, exam room furniture, and equipment-related products that outfit clinical environments for daily patient flow.\n\nFacilities teams and practice managers use this department when opening new rooms, refreshing outdated assets, or standardizing multi-site layouts. Review product details for intended use and configuration before ordering larger items. Pricing and stock status help capital and operating budgets stay aligned during renovations, expansions, and routine replacements.",
    metaDescription:
      "Clinic and facility equipment and furnishings: exam room furniture, carts, and related products with clear pricing and stock status.",
  },
  "environmental-services-evs": {
    intro:
      "Environmental services (EVS) supplies for hospitals, clinics, and long-term care facilities. Products in this department support housekeeping and infection-prevention teams with consumables used on floors, rooms, and high-touch areas.\n\nEVS directors can consolidate facility cleaning supplies under a single ordering channel with SKU-level pricing and stock status. Match products to your cleaning protocols, isolation procedures, waste handling, and floor-care programs. Keep high-turn paper, waste, and cleaning-related items on predictable reorder quantities across campuses.",
    metaDescription:
      "Environmental services supplies for healthcare facilities—housekeeping and infection-prevention products with clear pricing and stock status.",
  },
  "urology-ostomy": {
    intro:
      "Urology and ostomy supplies for clinics, hospitals, home care, and long-term care programs. Find catheters, drainage products, ostomy systems, and related accessories used in continence care, post-surgical recovery, and ongoing community support.\n\nContinuity of brand, size, and system components matters for patient comfort—reorder exact SKUs your clinicians and patients already use. Facilities, wound-ostomy nurses, and DME programs can manage multi-product kits with transparent pack sizes. Product cards show pricing and stock status for discharge planning and outpatient follow-up.",
    metaDescription:
      "Urology and ostomy supplies: catheters, drainage products, ostomy systems, and accessories with clear pricing and stock status per SKU.",
  },
  "skin-care": {
    intro:
      "Clinical skin care products for patient hygiene, skin protection, and facility care protocols across nursing, long-term care, and outpatient settings. Shop cleansers, protectants, lotions, and related items used to support daily hygiene and skin-integrity protocols.\n\nLong-term care and med-surg floors can standardize preferred products to simplify staff training and unit stock. Compare pack sizes for high-use products so bath carts and bedside kits stay complete. Product cards show pricing and stock status for nursing-led purchasing and high-census replenishment.",
    metaDescription:
      "Clinical skin care supplies for nursing and long-term care—cleansers, protectants, and hygiene products with clear pricing and stock status.",
  },
  "wound-closure": {
    intro:
      "Wound closure products for acute care, surgery, emergency departments, and procedural clinics. This category is primarily sutures and related closure supplies—including closure strips and adhesives used to approximate and secure wounds across service lines.\n\nStandardizing preferred closure products supports simpler preference cards and fewer mid-case substitutions. Emergency, OR, and minor-procedure teams can restock high-use sizes and materials based on case mix. Product cards show pricing and stock status so critical suture and closure SKUs stay visible to materials management and surgical services.",
    metaDescription:
      "Wound closure supplies for OR, ED, and clinics: sutures, closure strips, adhesives, and related products with clear pricing and stock status.",
  },
  "orthopedic-soft-goods": {
    intro:
      "Orthopedic soft goods for clinics, sports medicine, hospitals, urgent care, and rehab settings. Find braces, supports, wraps, and related soft goods used in injury care, post-operative recovery, and everyday musculoskeletal support.\n\nOrtho practices and physical therapy departments often need a reliable mix of sizes for same-day fittings and walk-in volume. Standardize core braces and supports while keeping specialty options available for complex cases. Product cards show pricing, sizing, and stock status so high-demand soft goods stay available for after-hours and weekend volume.",
    metaDescription:
      "Orthopedic soft goods for clinics and rehab: braces, supports, wraps, and related products with clear pricing and stock status per SKU.",
  },
};

export function getCategorySeoContent(
  slug: string,
): CategorySeoContent | null {
  return CATEGORY_SEO_CONTENT[slug] ?? null;
}

/** Truncate CMS description for use as a meta description (word-aware). */
export function truncateForMetaDescription(
  text: string,
  maxLength = 155,
): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;

  const sliced = normalized.slice(0, maxLength - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  const base = (lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced).trimEnd();
  return `${base.replace(/[.,;:!?-]+$/, "")}…`;
}
