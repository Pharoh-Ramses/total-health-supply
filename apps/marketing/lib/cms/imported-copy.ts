import { stegaClean } from "next-sanity";

import type { MarketingPage } from "@/lib/cms/types";
import { HOME_FAQS } from "@/lib/seo/home-faqs";

export function policyTitle(slug: string, title: string): string {
  return slug === "fulfillment-policy-page" &&
    /^(fulfillment policy page|fulfillment & return policy)$/i.test(stegaClean(title).trim())
    ? "Shipping and returns"
    : title;
}

export function customerPage(page: MarketingPage): MarketingPage {
  if (page._type === "policyPage") {
    const slug = stegaClean(page.slug ?? "");
    const title = policyTitle(slug, page.title ?? "");
    return {
      ...page,
      title,
      seo: page.seo?.title ? { ...page.seo, title: policyTitle(slug, page.seo.title) } : page.seo,
      sections: page.sections.map((section) => {
        if (section._type !== "hero") return section;
        const imported = stegaClean(section.summary ?? "").trim() ===
          "Imported from the existing policy page for editorial review.";
        return {
          ...section,
          heading: policyTitle(slug, section.heading),
          summary: imported ? null : section.summary,
        };
      }),
    };
  }
  if (page._type !== "homePage") return page;
  return {
    ...page,
    sections: page.sections.map((section) => {
      if (section._type !== "faq") return section;
      return {
        ...section,
        items: section.items.map((item) => {
          const block = item.answer[0];
          if (item.answer.length !== 1 || block.children?.length !== 1) return item;
          const span = block.children[0];
          const text = stegaClean(span.text ?? "");
          if (!/Payment clears before we purchase or ship\.|Matching products appear as you type|manage Subscribe & Save deliveries/.test(text)) {
            return item;
          }
          const current = HOME_FAQS.find((faq) => faq.question === stegaClean(item.question));
          if (!current) return item;
          return { ...item, answer: [{ ...block, children: [{ ...span, text: current.answer }] }] };
        }),
      };
    }),
  };
}
