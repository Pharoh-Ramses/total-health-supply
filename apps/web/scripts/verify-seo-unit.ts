/**
 * SEO helper checks: JSON-LD offers, graph, canonicals, FAQ, robots.
 * Run: npx tsx scripts/verify-seo-unit.ts
 */
import assert from "node:assert/strict";

import {
  breadcrumbJsonLd,
  jsonLdGraph,
  organizationJsonLd,
  productJsonLd,
  schemaAvailability,
  serializeJsonLd,
  websiteJsonLd,
} from "../lib/seo/json-ld";
import { readSiteIndexing } from "@ths/site-routing";
import { shopAssetUrl } from "../lib/seo/asset-path";
import { buildPageMetadata, SITE_NAME } from "../lib/seo/metadata";
import { shopRobotsPolicy } from "../lib/seo/robots-policy";
import { getSiteUrl } from "../lib/seo/site";
import {
  escapeSitemapXml,
  getStaticSitemapEntries,
  productShardLocations,
  renderSitemapIndex,
} from "../lib/seo/sitemap-data";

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

const graph = jsonLdGraph([websiteJsonLd(), organizationJsonLd()]);
assert.equal(graph["@context"], "https://schema.org");
const nodes = graph["@graph"] as Array<Record<string, unknown>>;
assert.ok(nodes.every((node) => !("@context" in node)));
assert.ok(nodes.some((node) => node["@type"] === "WebSite"));

const org = organizationJsonLd();
assert.deepEqual(org["@type"], ["Organization", "MedicalOrganization"]);
assert.ok(Array.isArray(org.sameAs));

const previousIndexing = process.env.THS_SITE_INDEXING;
const previousTopology = process.env.NEXT_PUBLIC_THS_SITE_TOPOLOGY;
const previousSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
process.env.THS_SITE_INDEXING = "public";
delete process.env.NEXT_PUBLIC_THS_SITE_TOPOLOGY;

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
assert.equal(
  meta.alternates?.canonical,
  `${getSiteUrl()}/categories/wound-care`,
);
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
assert.equal(sitemapPaths.includes("/"), false);
assert.ok(sitemapPaths.includes("/products"));
assert.ok(sitemapPaths.includes("/categories"));
assert.equal(sitemapPaths.includes("/contact"), false);
assert.equal(sitemapPaths.includes("/medspa-solutions"), false);
assert.equal(sitemapPaths.includes("/privacy-policy"), false);

const privateMeta = buildPageMetadata({
  title: "Cart",
  path: "/cart",
  noIndex: true,
});
assert.equal((privateMeta.robots as { index?: boolean }).index, false);

process.env.NEXT_PUBLIC_THS_SITE_TOPOLOGY = "composite";
process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3002";
const compositeMeta = buildPageMetadata({
  title: "Gloves",
  path: "/products/m4-local-synthetic",
});
const compositeOg = compositeMeta.openGraph?.images;
const compositeImage = Array.isArray(compositeOg) ? compositeOg[0] : undefined;
assert.equal(
  compositeImage !== undefined &&
    typeof compositeImage === "object" &&
    "url" in compositeImage
    ? compositeImage.url
    : "",
  "/shop-static/opengraph-image",
);
assert.equal(
  compositeMeta.alternates?.canonical,
  `${getSiteUrl()}/products/m4-local-synthetic`,
);
assert.equal(shopAssetUrl("/ths-logo.svg"), "/shop-static/ths-logo.svg");
assert.equal(
  shopAssetUrl("/site.webmanifest"),
  "/shop-static/site.webmanifest",
);

delete process.env.THS_SITE_INDEXING;
assert.equal(readSiteIndexing(process.env), "private");
const hidden = buildPageMetadata({
  title: "Wound care",
  path: "/categories/wound-care",
});
assert.equal((hidden.robots as { index?: boolean }).index, false);

const closed = shopRobotsPolicy({
  origin: "https://totalhealth.supply",
  topology: "composite",
  indexing: "public",
  authPaths: [],
  sitemapUrls: ["https://totalhealth.supply/sitemap.xml"],
});
assert.equal(
  closed.rules && !Array.isArray(closed.rules) ? closed.rules.disallow : null,
  "/",
);
assert.equal(closed.sitemap, undefined);
const standaloneRobots = shopRobotsPolicy({
  origin: "https://totalhealth.supply",
  topology: "standalone",
  indexing: "public",
  authPaths: ["/sign-in"],
  sitemapUrls: ["https://totalhealth.supply/sitemap.xml"],
});
assert.equal(Array.isArray(standaloneRobots.sitemap), true);
assert.equal(
  Array.isArray(standaloneRobots.rules) &&
    Array.isArray(standaloneRobots.rules[0]?.disallow) &&
    standaloneRobots.rules[0].disallow.includes("/cart") &&
    standaloneRobots.rules[0].disallow.includes("/sign-in"),
  true,
);

const indexXml = renderSitemapIndex([
  "https://totalhealth.supply/shop-static/catalog/sitemap.xml",
  "https://totalhealth.supply/products/sitemap/0.xml?x=1&y=2",
]);
assert.equal(indexXml.includes("<sitemapindex"), true);
assert.equal(indexXml.includes("<urlset"), false);
assert.equal(indexXml.includes("<url>"), false);
assert.equal(indexXml.includes("sitemap/0.xml?x=1&amp;y=2"), true);
assert.equal(escapeSitemapXml(`a<b>&"'`), "a&lt;b&gt;&amp;&quot;&apos;");
assert.deepEqual(productShardLocations(0), []);
assert.equal(
  productShardLocations(2)[1]?.endsWith("/products/sitemap/1.xml"),
  true,
);

if (previousIndexing === undefined) delete process.env.THS_SITE_INDEXING;
else process.env.THS_SITE_INDEXING = previousIndexing;
if (previousTopology === undefined)
  delete process.env.NEXT_PUBLIC_THS_SITE_TOPOLOGY;
else process.env.NEXT_PUBLIC_THS_SITE_TOPOLOGY = previousTopology;

if (previousSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
else process.env.NEXT_PUBLIC_SITE_URL = previousSiteUrl;

const siteSearch = websiteJsonLd();
const action = siteSearch.potentialAction as Record<string, unknown>;
const target = action.target as Record<string, unknown>;
assert.match(String(target.urlTemplate), /\/search\?q=\{search_term_string\}$/);

console.log("seo-unit: all checks passed");
