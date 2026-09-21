/**
 * SEO helper checks: JSON-LD offers, graph, canonicals, FAQ, robots.
 * Run: npx tsx scripts/verify-seo-unit.ts
 */
import assert from "node:assert/strict";

import { HOME_FAQS } from "../lib/seo/home-faqs";
import {
  breadcrumbJsonLd,
  faqJsonLd,
  jsonLdGraph,
  organizationJsonLd,
  productJsonLd,
  schemaAvailability,
  serializeJsonLd,
  websiteJsonLd,
} from "../lib/seo/json-ld";
import { buildPageMetadata, SITE_NAME } from "../lib/seo/metadata";
import { getSiteUrl } from "../lib/seo/site";
import { getStaticSitemapEntries } from "../lib/seo/sitemap-data";

const escaped = serializeJsonLd({ html: "<img src=x onerror=alert(1)>" });
assert.match(escaped, /\\u003cimg/);
assert.doesNotMatch(escaped, /<img/);

assert.equal(schemaAvailability("instock"), "https://schema.org/InStock");
assert.equal(schemaAvailability("outofstock"), "https://schema.org/OutOfStock");
assert.equal(schemaAvailability("onbackorder"), "https://schema.org/BackOrder");

const product = productJsonLd({
  name: "Nitrile exam gloves",
  description: "300/bx exam gloves",
  sku: "GLV-300",
  path: "/products/nitrile-exam-gloves",
  image: "/images/gloves.jpg",
  brand: "Example Brand",
  price: 12.85,
  stockStatus: "instock",
});

assert.equal(product["@type"], "Product");
const offer = product.offers as Record<string, unknown>;
assert.equal(offer["@type"], "Offer");
assert.equal(offer.price, "12.85");
assert.equal(offer.priceCurrency, "USD");
assert.equal(offer.availability, "https://schema.org/InStock");
assert.equal(offer.itemCondition, "https://schema.org/NewCondition");

const range = productJsonLd({
  name: "Syringes",
  path: "/products/syringes",
  minPrice: 4,
  maxPrice: 18.5,
  offerCount: 6,
  stockStatus: "onbackorder",
});
const aggregate = range.offers as Record<string, unknown>;
assert.equal(aggregate["@type"], "AggregateOffer");
assert.equal(aggregate.lowPrice, "4.00");
assert.equal(aggregate.highPrice, "18.50");
assert.equal(aggregate.offerCount, 6);
assert.equal(aggregate.availability, "https://schema.org/BackOrder");

const crumbs = breadcrumbJsonLd([
  { name: "Home", path: "/" },
  { name: "Catalog", path: "/products" },
]);
const crumbItems = crumbs.itemListElement as Array<Record<string, unknown>>;
assert.equal(crumbItems[0]?.position, 1);
assert.equal(crumbItems[1]?.position, 2);
assert.equal(crumbItems[1]?.name, "Catalog");

const faqs = faqJsonLd(HOME_FAQS);
assert.equal(faqs["@type"], "FAQPage");
const questions = faqs.mainEntity as unknown[];
assert.equal(questions.length, HOME_FAQS.length);
assert.ok(HOME_FAQS.some((faq) => /medical advice/i.test(faq.question)));

const graph = jsonLdGraph([websiteJsonLd(), organizationJsonLd()]);
assert.equal(graph["@context"], "https://schema.org");
const nodes = graph["@graph"] as Array<Record<string, unknown>>;
assert.ok(nodes.every((node) => !("@context" in node)));
assert.ok(nodes.some((node) => node["@type"] === "WebSite"));

const org = organizationJsonLd();
assert.deepEqual(org["@type"], ["Organization", "MedicalOrganization"]);
assert.ok(Array.isArray(org.sameAs));

const meta = buildPageMetadata({
  title: "Wound care",
  description: "Browse wound care supplies for clinics.",
  path: "/categories/wound-care",
});
assert.equal(
  typeof meta.title === "object" && meta.title && "absolute" in meta.title
    ? meta.title.absolute
    : meta.title,
  `Wound care · ${SITE_NAME}`,
);
assert.equal(meta.alternates?.canonical, `${getSiteUrl()}/categories/wound-care`);
assert.equal((meta.robots as { index?: boolean }).index, true);
const ogImages = meta.openGraph?.images;
assert.ok(Array.isArray(ogImages) && ogImages.length > 0);
const firstOg = ogImages[0];
assert.ok(
  typeof firstOg === "string"
    ? firstOg.includes("opengraph-image")
    : typeof firstOg === "object" &&
        firstOg !== null &&
        "url" in firstOg &&
        String(firstOg.url).includes("opengraph-image"),
);

const staticSitemap = getStaticSitemapEntries();
const sitemapPaths = staticSitemap.map((item) => new URL(item.url).pathname);
assert.ok(sitemapPaths.includes("/"));
assert.ok(sitemapPaths.includes("/products"));
assert.ok(sitemapPaths.includes("/categories"));
assert.ok(sitemapPaths.includes("/contact"));
assert.ok(sitemapPaths.includes("/medspa-solutions"));

const privateMeta = buildPageMetadata({
  title: "Cart",
  path: "/cart",
  noIndex: true,
});
assert.equal((privateMeta.robots as { index?: boolean }).index, false);

const siteSearch = websiteJsonLd();
const action = siteSearch.potentialAction as Record<string, unknown>;
const target = action.target as Record<string, unknown>;
assert.match(String(target.urlTemplate), /\/search\?q=\{search_term_string\}$/);

console.log("seo-unit: all checks passed");
