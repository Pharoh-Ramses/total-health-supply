import assert from "node:assert/strict";

import {
  SHOP_ASSET_PREFIX,
  SHOP_CATALOG_SITEMAP_PATH,
  SHOP_IMAGE_PATH,
  SHOP_SITEMAP_INDEX_PATH,
  defaultMarketingOrigin,
  defaultShopOrigin,
  isShopOwnedPathname,
  marketingHomeHref,
  marketingCodePaths,
  marketingPracticePages,
  marketingPolicyPages,
  marketingShopRedirects,
  readLinkOrigins,
  readPublicTopologyKind,
  readSiteIndexing,
  readSiteTopology,
  reservedCmsSlugs,
  resolveShopHref,
  shopEditorialRedirects,
  shopOwnedAssetPath,
  shopPathOwnership,
  shopRewriteSources,
  shouldHardNavigate,
} from "./public-site.ts";

const valid = {
  THS_SITE_TOPOLOGY: "composite",
  NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:3002",
  SHOP_UPSTREAM_ORIGIN: "http://127.0.0.1:3000",
};

assert.deepEqual(readSiteTopology({}), { kind: "standalone" });
assert.deepEqual(readSiteTopology({ THS_SITE_TOPOLOGY: "standalone" }), {
  kind: "standalone",
});

const composite = readSiteTopology(valid);
assert.equal(composite.kind, "composite");
if (composite.kind === "composite") {
  assert.equal(composite.publicHost, "127.0.0.1:3002");
  assert.equal(composite.upstreamOrigin, "http://127.0.0.1:3000");
}

assert.throws(
  () => readSiteTopology({ THS_SITE_TOPOLOGY: "composite" }),
  /NEXT_PUBLIC_SITE_URL/,
);
assert.throws(
  () =>
    readSiteTopology({
      ...valid,
      NEXT_PUBLIC_SITE_URL: "http://user:secret-pass@127.0.0.1:3002",
    }),
  (error: unknown) => {
    assert.equal(error instanceof Error, true);
    if (error instanceof Error) {
      assert.equal(error.message.includes("secret-pass"), false);
    }
    return true;
  },
);
assert.throws(
  () =>
    readSiteTopology({
      ...valid,
      NEXT_PUBLIC_SITE_URL: "http://example.com",
    }),
  /HTTPS/,
);
assert.throws(
  () =>
    readSiteTopology({
      ...valid,
      NEXT_PUBLIC_SITE_URL: "https://example.com/shop",
    }),
  /origin/,
);
assert.throws(
  () =>
    readSiteTopology({
      ...valid,
      SHOP_UPSTREAM_ORIGIN: "http://127.0.0.1:3002",
    }),
  /differ/,
);

const sources = shopRewriteSources();
assert.equal(sources.includes("/products"), true);
assert.equal(sources.includes("/products/:path+"), true);
assert.equal(sources.includes("/member/:path+"), true);
assert.equal(sources.includes("/__clerk/:path+"), true);
assert.equal(sources.includes(`${SHOP_ASSET_PREFIX}/:path+`), true);
assert.equal(sources.includes("/api/checkout/:path+"), true);
assert.equal(sources.includes("/api/search"), true);
assert.equal(sources.includes("/api/contact"), true);
assert.equal(sources.includes("/api/shipstation/webhook"), true);
assert.equal(sources.includes("/api/intake"), false);
assert.equal(sources.includes("/api/:path+"), false);
assert.equal(sources.includes("/shop"), false);
assert.equal(sources.includes("/shop/:path+"), false);
assert.equal(SHOP_IMAGE_PATH, "/shop-static/_next/image");
assert.deepEqual(marketingShopRedirects[0], {
  source: "/shop",
  destination: "/products",
});

assert.equal(isShopOwnedPathname("/products"), true);
assert.equal(isShopOwnedPathname("/products/sitemap/1.xml"), true);
assert.equal(isShopOwnedPathname("/search"), true);
assert.equal(isShopOwnedPathname("/member/session"), true);
assert.equal(isShopOwnedPathname("/welcome/products"), true);
assert.equal(isShopOwnedPathname("/shop-static/_next/image"), true);
assert.equal(isShopOwnedPathname("/api/search"), true);
assert.equal(isShopOwnedPathname("/api/checkout/square/payment"), true);
assert.equal(isShopOwnedPathname("/api/contact"), true);
assert.equal(isShopOwnedPathname("/api/shipstation/webhook"), true);
assert.equal(isShopOwnedPathname("/api/intake"), false);
assert.equal(isShopOwnedPathname("/api/draft-mode/enable"), false);
assert.equal(isShopOwnedPathname("/api/not-real"), false);
assert.equal(isShopOwnedPathname("/contact"), false);
assert.equal(isShopOwnedPathname("/shop"), false);
assert.equal(isShopOwnedPathname("/"), false);

assert.equal(shouldHardNavigate("/contact", "composite"), true);
assert.equal(shouldHardNavigate("/contact?x=1#y", "composite"), true);
assert.equal(shouldHardNavigate("/", "composite"), true);
assert.equal(shouldHardNavigate("/products?q=1", "composite"), false);
assert.equal(shouldHardNavigate("/contact", "standalone"), false);
assert.equal(shouldHardNavigate("mailto:care@example.com", "standalone"), true);

assert.equal(readSiteIndexing({}), "private");
assert.equal(readSiteIndexing({ THS_SITE_INDEXING: "private" }), "private");
assert.equal(readSiteIndexing({ THS_SITE_INDEXING: "public" }), "public");
assert.throws(
  () => readSiteIndexing({ THS_SITE_INDEXING: "all" }),
  /THS_SITE_INDEXING/,
);
assert.equal(readPublicTopologyKind({}), "standalone");
assert.equal(
  readPublicTopologyKind({ NEXT_PUBLIC_THS_SITE_TOPOLOGY: "composite" }),
  "composite",
);
assert.equal(
  shopOwnedAssetPath("/favicon-32x32.png", "standalone"),
  "/favicon-32x32.png",
);
assert.equal(
  shopOwnedAssetPath("/favicon-32x32.png", "composite"),
  "/shop-static/favicon-32x32.png",
);
assert.equal(
  shopOwnedAssetPath("/opengraph-image", "composite"),
  "/shop-static/opengraph-image",
);
assert.throws(
  () => shopOwnedAssetPath("../favicon.ico", "composite"),
  /root-relative/,
);
assert.equal(isShopOwnedPathname(SHOP_CATALOG_SITEMAP_PATH), true);
assert.equal(isShopOwnedPathname(SHOP_SITEMAP_INDEX_PATH), true);

for (const slug of [
  "shop",
  "member",
  "shop-static",
  "__clerk",
  "products",
  "contact",
]) {
  assert.equal(reservedCmsSlugs.includes(slug), true, slug);
}

const localOrigins = readLinkOrigins({});
assert.equal(localOrigins.marketing, defaultMarketingOrigin);
assert.equal(localOrigins.shop, defaultShopOrigin);
assert.deepEqual(shopPathOwnership("/contact"), {
  owner: "marketing",
  shopRequest: "redirect",
});
assert.deepEqual(shopPathOwnership("/individual-supplies"), {
  owner: "marketing",
  shopRequest: "redirect",
});
assert.deepEqual(shopPathOwnership("/credit-application"), {
  owner: "marketing",
  shopRequest: "redirect",
});
assert.deepEqual(shopPathOwnership("/privacy-policy"), {
  owner: "marketing",
  shopRequest: "redirect",
});
assert.deepEqual(shopPathOwnership("/"), {
  owner: "shop",
  shopRequest: "render",
});
assert.equal(marketingHomeHref(localOrigins), defaultMarketingOrigin);
assert.equal(
  resolveShopHref("/contact?sku=1#form", localOrigins),
  `${defaultMarketingOrigin}/contact?sku=1#form`,
);
assert.equal(
  resolveShopHref("/individual-supplies?source=shop", localOrigins),
  `${defaultMarketingOrigin}/individual-supplies?source=shop`,
);
assert.equal(
  resolveShopHref("/credit-application#apply", localOrigins),
  `${defaultMarketingOrigin}/credit-application#apply`,
);
assert.equal(resolveShopHref("/products?q=1", localOrigins), "/products?q=1");
assert.equal(
  resolveShopHref("/urgent-care-solutions", localOrigins),
  `${defaultMarketingOrigin}/urgent-care-solutions`,
);
assert.equal(
  resolveShopHref("mailto:care@example.com", localOrigins),
  "mailto:care@example.com",
);
assert.equal(resolveShopHref("/", localOrigins), "/");

assert.throws(
  () => readLinkOrigins({ NEXT_PUBLIC_SITE_URL: "https://shop.example.com" }),
  /NEXT_PUBLIC_MARKETING_URL/,
);
assert.throws(
  () =>
    readLinkOrigins(
      { NEXT_PUBLIC_MARKETING_URL: "https://example.com" },
      "marketing",
    ),
  /NEXT_PUBLIC_SHOP_URL/,
);
assert.throws(
  () => readLinkOrigins({ NODE_ENV: "production" }),
  /NEXT_PUBLIC_MARKETING_URL/,
);
for (const key of [
  "NEXT_PUBLIC_MARKETING_URL",
  "NEXT_PUBLIC_SHOP_URL",
  "NEXT_PUBLIC_SITE_URL",
]) {
  for (const value of [
    "not-a-url",
    "https://example.com/path",
    "http://example.com",
    "https://example.com/",
  ]) {
    assert.throws(
      () => readLinkOrigins({ [key]: value }),
      /origin/,
      `${key} ${value}`,
    );
  }
}
assert.throws(
  () => readLinkOrigins({ NEXT_PUBLIC_THS_SITE_TOPOLOGY: "invalid" }),
  /TOPOLOGY/,
);
assert.deepEqual(
  readLinkOrigins(
    { NEXT_PUBLIC_SITE_URL: "http://localhost:3002" },
    "marketing",
  ),
  localOrigins,
);
assert.equal(
  readLinkOrigins(
    {
      NEXT_PUBLIC_SITE_URL: "https://example.com",
      NEXT_PUBLIC_SHOP_URL: "https://shop.example.com",
    },
    "marketing",
  ).marketing,
  "https://example.com",
);
for (const path of marketingCodePaths) {
  assert.equal(shopPathOwnership(path).owner, "marketing");
  assert.equal(
    resolveShopHref(`${path}/?a=1#form`, localOrigins),
    `${defaultMarketingOrigin}${path}?a=1#form`,
  );
}
assert.equal(marketingPracticePages.length, 9);
assert.equal(marketingPolicyPages.length, 3);

const explicit = readLinkOrigins({
  NEXT_PUBLIC_SITE_URL: "https://totalhealth.supply",
  NEXT_PUBLIC_MARKETING_URL: "https://www.totalhealth.supply",
});
assert.equal(explicit.marketing, "https://www.totalhealth.supply");
const publishedRedirects = shopEditorialRedirects({
  NEXT_PUBLIC_SITE_URL: "https://totalhealth.supply",
  NEXT_PUBLIC_MARKETING_URL: "https://www.totalhealth.supply",
});
assert.equal(publishedRedirects[0]?.source, "/contact");
assert.equal(
  publishedRedirects[0]?.destination,
  "https://www.totalhealth.supply/contact",
);
assert.equal(publishedRedirects[0]?.permanent, true);

assert.equal(
  publishedRedirects.find((rule) => rule.source === "/individual-supplies")
    ?.destination,
  "https://www.totalhealth.supply/individual-supplies",
);
assert.equal(
  publishedRedirects.find((rule) => rule.source === "/credit-application")
    ?.destination,
  "https://www.totalhealth.supply/credit-application",
);

const localRedirects = shopEditorialRedirects({});
assert.equal(
  localRedirects.find((rule) => rule.source === "/contact/")?.destination,
  `${defaultMarketingOrigin}/contact`,
);
assert.equal(
  localRedirects.find((rule) => rule.source === "/individual-supplies/")
    ?.destination,
  `${defaultMarketingOrigin}/individual-supplies`,
);
assert.equal(
  localRedirects.find((rule) => rule.source === "/credit-application/")
    ?.destination,
  `${defaultMarketingOrigin}/credit-application`,
);
assert.equal(localRedirects[0]?.permanent, false);

const compositeLinks = readLinkOrigins({
  NEXT_PUBLIC_THS_SITE_TOPOLOGY: "composite",
  NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:3002",
});
assert.equal(compositeLinks.marketing, "http://127.0.0.1:3002");
assert.equal(compositeLinks.shop, "http://127.0.0.1:3002");
assert.equal(resolveShopHref("/contact", compositeLinks), "/contact");
assert.equal(marketingHomeHref(compositeLinks), "/");
const compositeRedirects = shopEditorialRedirects({
  THS_SITE_TOPOLOGY: "composite",
  NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:3002",
  SHOP_UPSTREAM_ORIGIN: "http://127.0.0.1:3000",
});
assert.equal(
  compositeRedirects.find((rule) => rule.source === "/request-a-quote")
    ?.destination,
  "http://127.0.0.1:3002/request-a-quote",
);
assert.throws(
  () =>
    readLinkOrigins({
      NEXT_PUBLIC_MARKETING_URL: "http://127.0.0.1:3000",
      NEXT_PUBLIC_SHOP_URL: "http://127.0.0.1:3000",
    }),
  /differ/,
);
assert.equal(
  readLinkOrigins({
    ...valid,
    NEXT_PUBLIC_MARKETING_URL: "https://other.example.com",
  }).marketing,
  valid.NEXT_PUBLIC_SITE_URL,
);
console.log("site routing checks ok");

import { legacyProductAlias, legacyShopPath } from "./legacy.ts";

for (const [old, target] of [
  ["/", null],
  ["/?s=gauze+4%22&post_type=product", "/search?q=gauze+4%22"],
  ["/shop/wound-care/gauze/sponges/dukal-woven-cotton-gauze-spongescs-4/", "/products/dukal-woven-cotton-gauze-spongescs-4"],
  ["/shop/bandages/3m-ace-brand-elastic-bandagescs/", "/products/3m-ace-brand-elastic-bandagescs-17990"],
  ["/shop/bandages/3m-ace-brand-elastic-bandages-cs/", "/search?q=3m+ace+brand+elastic+bandages+cs"],
  ["/product-category/supplies/exam-gloves/", "/categories/exam-gloves"],
  ["/my-account/lost-password/?key=old&login=customer", "/sign-in"],
  ["/my-account/orders/", "/account/orders"],
  ["/my-account/view-order/74001/", "/account/orders?q=74001"],
  ["/my-account/edit-address/shipping/", "/account/addresses"],
  ["/checkout/order-received/123/?key=old", "/account/orders"],
  ["/account/orders", null],
  ["/checkout", null],
  ["/cart", null],
] as const) {
  assert.equal(legacyShopPath(new URL(old, defaultShopOrigin)), target, old);
}

assert.equal(legacyProductAlias("dynarex-nitrile-exam-glovescs"), "/products/dynarex-nitrile-exam-glovescs-43162");
assert.equal(legacyProductAlias("unknown-product-123456"), null);
assert.equal(legacyProductAlias("constructor"), null);
