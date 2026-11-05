export type HomeFaq = {
  question: string;
  answer: string;
};

/**
 * Direct-answer FAQs for homepage AEO (AI Overviews, sitelinks, voice).
 * Keep answers factual and purchasing-oriented — this is YMYL-adjacent.
 */
export const HOME_FAQS: HomeFaq[] = [
  {
    question: "What medical supplies does Total Health Supply sell?",
    answer:
      "Total Health Supply is a wholesale catalog of medical and surgical supplies for clinics, ambulatory surgery centers, urgent care, laboratories, and care facilities. Search more than 68,000 SKUs with published pricing and stock status.",
  },
  {
    question: "How do I search the catalog by SKU?",
    answer:
      "Use the search field in the header or on the homepage. Enter at least two characters of a product name or SKU. Matching products appear as you type, and the search results page lists the full set.",
  },
  {
    question: "Do product pages show current stock status?",
    answer:
      "Yes. Product cards and product detail pages show in stock, backorder, or out of stock so purchasing teams can order against current availability.",
  },
  {
    question: "Who can order from Total Health Supply?",
    answer:
      "We serve licensed clinics, surgery centers, laboratories, and care facilities. Create an account to save addresses, reorder standing items, and manage Subscribe & Save deliveries.",
  },
  {
    question: "Is catalog product information medical advice?",
    answer:
      "No. SKU data, pricing, and product descriptions are for purchasing and inventory. They are not clinical, diagnostic, or treatment advice. Follow licensed clinicians, manufacturer instructions for use, and your facility protocols.",
  },
];
