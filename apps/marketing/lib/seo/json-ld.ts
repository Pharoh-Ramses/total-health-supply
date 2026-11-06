import {
  CONTACT_EMAIL,
  CONTACT_PHONE_HREF,
} from "@/lib/contact-config";
import { FOOTER_ADDRESS, footerSocialLinks } from "@/lib/footer-config";
import { getShopOrigin } from "@/lib/origins";
import { SITE_DEFAULT_DESCRIPTION, SITE_NAME } from "@/lib/seo/metadata";
import { absoluteUrl, getSiteUrl } from "@/lib/seo/site";

export type JsonLd = Record<string, unknown>;

/** E.164 telephone for structured data (display format stays in UI). */
function organizationTelephone(): string {
  return CONTACT_PHONE_HREF.replace(/^tel:/i, "");
}

/** Serialize JSON-LD for a script tag; escape `<` to reduce XSS risk. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** Strip @context so nodes can sit inside a top-level @graph. */
function withoutContext(node: JsonLd): JsonLd {
  const rest = { ...node };
  delete rest["@context"];
  return rest;
}

/** Combine schema entities with a single @context (Google-recommended). */
export function jsonLdGraph(nodes: JsonLd[]): JsonLd {
  return {
    "@context": "https://schema.org",
    "@graph": nodes.map(withoutContext),
  };
}

export function organizationJsonLd(): JsonLd {
  const siteUrl = getSiteUrl();

  return {
    "@context": "https://schema.org",
    "@type": ["Organization", "MedicalOrganization"],
    name: SITE_NAME,
    url: siteUrl,
    logo: absoluteUrl("/android-chrome-512x512.png"),
    image: absoluteUrl("/opengraph-image"),
    description: SITE_DEFAULT_DESCRIPTION,
    email: CONTACT_EMAIL,
    telephone: organizationTelephone(),
    address: {
      "@type": "PostalAddress",
      streetAddress: FOOTER_ADDRESS.line1,
      addressLocality: FOOTER_ADDRESS.city,
      addressRegion: FOOTER_ADDRESS.region,
      postalCode: FOOTER_ADDRESS.postalCode,
      addressCountry: FOOTER_ADDRESS.country,
    },
    areaServed: {
      "@type": "Country",
      name: "United States",
    },
    sameAs: footerSocialLinks.map((link) => link.href),
    contactPoint: {
      "@type": "ContactPoint",
      telephone: organizationTelephone(),
      email: CONTACT_EMAIL,
      contactType: "customer service",
      areaServed: "US",
      availableLanguage: "English",
    },
    openingHoursSpecification: {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
      opens: "08:30",
      closes: "17:30",
    },
  };
}

export function breadcrumbJsonLd(
  items: Array<{ name: string; path: string }>,
): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function faqJsonLd(
  faqs: Array<{ question: string; answer: string }>,
): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

/** WebSite + SearchAction so Google can surface sitelinks search box. */
export function websiteJsonLd(): JsonLd {
  const siteUrl = getSiteUrl();

  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: siteUrl,
    description: SITE_DEFAULT_DESCRIPTION,
    inLanguage: "en-US",
    publisher: {
      "@type": "Organization",
      name: SITE_NAME,
      url: siteUrl,
    },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${getShopOrigin()}/search?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

/** WebPage entity for clearer document identity. */
export function webPageJsonLd(input: {
  name: string;
  description: string;
  path?: string;
}): JsonLd {
  const pageUrl = absoluteUrl(input.path ?? "/");

  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: input.name,
    description: input.description,
    url: pageUrl,
    inLanguage: "en-US",
    isPartOf: {
      "@type": "WebSite",
      name: SITE_NAME,
      url: getSiteUrl(),
    },
    about: {
      "@type": "Organization",
      name: SITE_NAME,
      url: getSiteUrl(),
    },
  };
}

export function contactPageJsonLd(input: {
  name: string;
  description: string;
}): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "ContactPage",
    name: input.name,
    description: input.description,
    url: absoluteUrl("/contact"),
    inLanguage: "en-US",
    isPartOf: {
      "@type": "WebSite",
      name: SITE_NAME,
      url: getSiteUrl(),
    },
    mainEntity: {
      "@type": "Organization",
      name: SITE_NAME,
      url: getSiteUrl(),
      email: CONTACT_EMAIL,
      telephone: organizationTelephone(),
    },
  };
}

/** ItemList for curated product grids (best sellers, featured collections). */
export function itemListJsonLd(input: {
  name: string;
  description?: string;
  items: Array<{ name: string; path: string; image?: string | null }>;
}): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: input.name,
    description: input.description,
    numberOfItems: input.items.length,
    itemListElement: input.items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: absoluteUrl(item.path),
      name: item.name,
      ...(item.image ? { image: absoluteUrl(item.image) } : {}),
    })),
  };
}

export function collectionPageJsonLd(input: {
  name: string;
  description: string;
  path: string;
  items: Array<{ name: string; path: string; image?: string | null }>;
}): JsonLd {
  const list = withoutContext(
    itemListJsonLd({
      name: input.name,
      description: input.description,
      items: input.items,
    }),
  );

  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: input.name,
    description: input.description,
    url: absoluteUrl(input.path),
    inLanguage: "en-US",
    isPartOf: {
      "@type": "WebSite",
      name: SITE_NAME,
      url: getSiteUrl(),
    },
    mainEntity: list,
  };
}
