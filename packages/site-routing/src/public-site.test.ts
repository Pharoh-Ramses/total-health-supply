import assert from "node:assert/strict";

import {
  SHOP_ASSET_PREFIX,
  SHOP_CATALOG_SITEMAP_PATH,
  SHOP_IMAGE_PATH,
  SHOP_SITEMAP_INDEX_PATH,
  isShopOwnedPathname,
  marketingShopRedirects,
  readPublicTopologyKind,
  readSiteIndexing,
  readSiteTopology,
  reservedCmsSlugs,
  shopOwnedAssetPath,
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
assert.throws(() => readSiteIndexing({ THS_SITE_INDEXING: "all" }), /THS_SITE_INDEXING/);
assert.equal(readPublicTopologyKind({}), "standalone");
assert.equal(
  readPublicTopologyKind({ NEXT_PUBLIC_THS_SITE_TOPOLOGY: "composite" }),
  "composite",
);
assert.equal(shopOwnedAssetPath("/favicon-32x32.png", "standalone"), "/favicon-32x32.png");
assert.equal(
  shopOwnedAssetPath("/favicon-32x32.png", "composite"),
  "/shop-static/favicon-32x32.png",
);
assert.equal(shopOwnedAssetPath("/opengraph-image", "composite"), "/shop-static/opengraph-image");
assert.throws(() => shopOwnedAssetPath("../favicon.ico", "composite"), /root-relative/);
assert.equal(isShopOwnedPathname(SHOP_CATALOG_SITEMAP_PATH), true);
assert.equal(isShopOwnedPathname(SHOP_SITEMAP_INDEX_PATH), true);

for (const slug of ["shop", "member", "shop-static", "__clerk", "products", "contact"]) {
  assert.equal(reservedCmsSlugs.includes(slug), true, slug);
}

console.log("site routing checks ok");
