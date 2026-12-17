import { ORDERING_SUMMARY } from "@/lib/ordering";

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
      "Enter at least two characters of a product name or SKU and select Search. An exact SKU match opens the product. Other searches show matching items in the shop.",
  },
  {
    question: "Do product pages show current stock status?",
    answer:
      `We can list items that we need to order from a vendor. ${ORDERING_SUMMARY}`,
  },
  {
    question: "Who can order from Total Health Supply?",
    answer:
      "We serve clinics, surgery centers, laboratories and care facilities. Individuals and caregivers can use the Individual supplies page to ask about personal purchases.",
  },
  {
    question: "Is catalog product information medical advice?",
    answer:
      "No. SKU data, pricing, and product descriptions are for purchasing and inventory. They are not clinical, diagnostic, or treatment advice. Follow licensed clinicians, manufacturer instructions for use, and your facility protocols.",
  },
];
