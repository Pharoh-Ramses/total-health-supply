import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { defaultPracticeSolutions } from "../lib/content/practice-solution-defaults";
import { parsePublicHighlight } from "../lib/highlights";
import { resolvePublicHref, shopSearchHref } from "../lib/links";
import {
  defaultMarketingOrigin,
  defaultShopOrigin,
  marketingCanonical,
} from "../lib/origins";
import { productSectionState } from "../lib/product-section";
import { getAnnouncement } from "../lib/public-catalog";
import { publicPromotionCopy, publicSale } from "../lib/public-copy";
import { isMarketingPath, marketingAssetPaths, marketingRoutes } from "../lib/routes";
import { marketingRobots, marketingSitemap } from "../lib/seo/marketing-index";
import { buildPageMetadata } from "../lib/seo/metadata";

const previousIndexing = process.env.THS_SITE_INDEXING;
try {
  for (const mode of [undefined, "private", "public"]) {
    if (mode === undefined) delete process.env.THS_SITE_INDEXING;
    else process.env.THS_SITE_INDEXING = mode;
    const robots = buildPageMetadata({ path: "/contact" }).robots;
    assert.ok(robots && typeof robots === "object");
    assert.equal(robots.index, mode === "public", `page indexing in ${mode ?? "default"} mode`);
  }
  const robots = buildPageMetadata({ path: "/contact", noIndex: true }).robots;
  assert.ok(robots && typeof robots === "object");
  assert.equal(robots.index, false, "page noindex overrides public site indexing");
} finally {
  if (previousIndexing === undefined) delete process.env.THS_SITE_INDEXING;
  else process.env.THS_SITE_INDEXING = previousIndexing;
}

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const origins = {
  marketing: defaultMarketingOrigin,
  shop: defaultShopOrigin,
};

const practicePaths = [
  "/peptides-iv-solutions",
  "/urgent-care-solutions",
  "/medspa-solutions",
  "/sud-solutions",
  "/direct-primary-care-solutions",
  "/obgyn-solutions",
  "/laboratory-solutions",
  "/assisted-living-solutions",
  "/concierge-medical-solutions",
] as const;

const policyPaths = [
  "/privacy-policy",
  "/fulfillment-policy-page",
  "/credit-program-terms-and-conditions",
] as const;

const routes = marketingRoutes();
assert.deepEqual(
  routes.map((route) => route.path),
  [
    "/",
    "/contact",
    "/request-a-quote",
    "/how-ordering-works",
    "/individual-supplies",
    "/credit-application",
    ...practicePaths,
    ...policyPaths,
  ],
);
assert.deepEqual(
  routes.filter((route) => route.kind === "practice").map((route) => route.path),
  practicePaths,
);
assert.deepEqual(
  routes.filter((route) => route.kind === "policy").map((route) => route.path),
  policyPaths,
);
assert.deepEqual(
  defaultPracticeSolutions.map(({ slug }) => `/${slug}`).sort(),
  [...practicePaths].sort(),
  "every practice route has fallback content",
);
for (const routePath of policyPaths) {
  assert.equal(existsSync(path.join(appRoot, "content/legal", `${routePath.slice(1)}.html`)), true);
  assert.equal(existsSync(path.join(appRoot, "content/legal", `${routePath.slice(1)}.meta.json`)), true);
}
assert.equal(isMarketingPath("/contact"), true);
assert.equal(isMarketingPath("/request-a-quote"), true);
assert.equal(isMarketingPath("/how-ordering-works"), true);
assert.equal(isMarketingPath("/individual-supplies"), true);
assert.equal(isMarketingPath("/credit-application"), true);
assert.equal(isMarketingPath("/products"), false);
assert.equal(isMarketingPath("/search"), false);

const encodedSku = shopSearchHref("SKU 100/A", origins.shop);
assert.equal(encodedSku, `${origins.shop}/search?q=SKU%20100%2FA`);
assert.equal(new URL(encodedSku).searchParams.get("q"), "SKU 100/A");

const gloveSku = shopSearchHref("GLV 300/BX", origins.shop);
assert.equal(gloveSku, `${origins.shop}/search?q=GLV%20300%2FBX`);
assert.equal(new URL(gloveSku).searchParams.get("q"), "GLV 300/BX");

const fromContent = resolvePublicHref("/search?q=nitrile+gloves", origins);
assert.equal(fromContent.kind, "shop");
assert.equal(fromContent.href, `${origins.shop}/search?q=nitrile+gloves`);
assert.equal(new URL(fromContent.href).searchParams.get("q"), "nitrile gloves");

const searchWithPage = resolvePublicHref("/search?q=a&page=2&q=b#r", origins);
assert.equal(searchWithPage.kind, "shop");
assert.equal(searchWithPage.href, `${origins.shop}/search?q=a&page=2&q=b#r`);

const productWithQuery = resolvePublicHref(
  "/products/sku?campaign=m4&campaign=b#details",
  origins,
);
assert.deepEqual(productWithQuery, {
  kind: "shop",
  href: `${origins.shop}/products/sku?campaign=m4&campaign=b#details`,
});

assert.deepEqual(resolvePublicHref("/shop?x=1", origins), {
  kind: "marketing",
  href: "/shop?x=1",
});

assert.deepEqual(resolvePublicHref("/products/nitrile-gloves", origins), {
  kind: "shop",
  href: `${origins.shop}/products/nitrile-gloves`,
});
assert.deepEqual(resolvePublicHref("/products/percent%?campaign=m1#details", origins), {
  kind: "shop",
  href: `${origins.shop}/products/percent%?campaign=m1#details`,
});
assert.deepEqual(resolvePublicHref("/cart", origins), {
  kind: "shop",
  href: `${origins.shop}/cart`,
});
assert.deepEqual(resolvePublicHref("/sign-in", origins), {
  kind: "shop",
  href: `${origins.shop}/sign-in`,
});
assert.deepEqual(resolvePublicHref("/contact", origins), {
  kind: "marketing",
  href: "/contact",
});
assert.deepEqual(resolvePublicHref("/peptides-iv-solutions", origins), {
  kind: "marketing",
  href: "/peptides-iv-solutions",
});
assert.deepEqual(resolvePublicHref("/not-a-marketing-page", origins), {
  kind: "marketing",
  href: "/not-a-marketing-page",
});
assert.deepEqual(resolvePublicHref("#ordering", origins), {
  kind: "hash",
  href: "#ordering",
});
assert.deepEqual(resolvePublicHref("mailto:customercare@totalhealth.supply", origins), {
  kind: "external",
  href: "mailto:customercare@totalhealth.supply",
});
assert.equal(
  resolvePublicHref("https://maps.google.com/?q=Irvine", origins).kind,
  "external",
);

const sitemapUrls = marketingSitemap(
  origins.marketing,
  [
    { path: "/", kind: "home", title: "Home", label: "Home", noIndex: false },
    ...practicePaths.map((routePath) => ({
      path: routePath,
      kind: "practice" as const,
      title: routePath,
      label: routePath,
      noIndex: false,
    })),
    ...policyPaths.map((routePath) => ({
      path: routePath,
      kind: "policy" as const,
      title: routePath,
      label: routePath,
      noIndex: false,
    })),
    { path: "/contact", kind: "contact" as const, title: "Contact", label: "Contact", noIndex: false },
    {
      path: "/draft-only",
      kind: "landing" as const,
      title: "Hidden",
      label: "Hidden",
      noIndex: true,
    },
  ],
  new Date("2026-01-01T00:00:00.000Z"),
).map((entry) => entry.url);
assert.deepEqual(sitemapUrls, [
  origins.marketing,
  ...practicePaths.map((routePath) => marketingCanonical(routePath, origins.marketing)),
  ...policyPaths.map((routePath) => marketingCanonical(routePath, origins.marketing)),
  marketingCanonical("/contact", origins.marketing),
]);
assert.equal(sitemapUrls.some((url) => url.includes("/draft-only")), false);
for (const url of sitemapUrls) {
  assert.equal(url.startsWith(`${origins.marketing}`), true);
  assert.equal(url.includes(origins.shop), false);
  assert.equal(url.includes("/products"), false);
}

const robots = marketingRobots(origins.marketing);
assert.equal(robots.sitemap, `${origins.marketing}/sitemap.xml`);
assert.equal(robots.host, origins.marketing);
assert.equal(
  robots.rules && !Array.isArray(robots.rules) && Array.isArray(robots.rules.disallow)
    ? robots.rules.disallow.includes("/products") &&
        robots.rules.disallow.includes("/cart") &&
        robots.rules.disallow.includes("/api/shipstation") &&
        robots.rules.disallow.includes("/studio") &&
        robots.rules.disallow.includes("/api/draft-mode")
    : false,
  true,
);

const compositeRobots = marketingRobots(origins.marketing, {
  topology: "composite",
  indexing: "public",
});
assert.equal(Array.isArray(compositeRobots.sitemap), true);
assert.deepEqual(compositeRobots.sitemap, [
  `${origins.marketing}/sitemap.xml`,
  `${origins.marketing}/shop-static/sitemap-index.xml`,
]);
const compositeRules =
  compositeRobots.rules && !Array.isArray(compositeRobots.rules) ? compositeRobots.rules : null;
assert.equal(compositeRules !== null, true);
assert.equal(
  Array.isArray(compositeRules?.allow) &&
    compositeRules.allow.includes("/products") &&
    compositeRules.allow.includes("/categories"),
  true,
);
assert.equal(
  Array.isArray(compositeRules?.disallow) &&
    compositeRules.disallow.includes("/cart") &&
    compositeRules.disallow.includes("/account") &&
    compositeRules.disallow.includes("/api/") &&
    compositeRules.disallow.includes("/studio") &&
    compositeRules.disallow.includes("/sign-in") &&
    !compositeRules.disallow.includes("/products") &&
    !compositeRules.disallow.includes("/categories"),
  true,
);
const privateRobots = marketingRobots(origins.marketing, {
  topology: "composite",
  indexing: "private",
});
assert.equal(privateRobots.sitemap, undefined);
assert.equal(
  privateRobots.rules && !Array.isArray(privateRobots.rules)
    ? privateRobots.rules.disallow
    : null,
  "/",
);

const highlight = parsePublicHighlight({
  skuId: "sku_public",
  sku: "GLV 300/BX",
  title: "Nitrile exam gloves",
  slug: "nitrile-exam-gloves",
  imageUrl: "https://cdn.example/gloves.jpg",
  advertisedPrice: 12.85,
  retailPrice: 15,
  wholesalePrice: 4.25,
  onHand: 900,
  reserved: 17,
  available: 883,
  categories: [{ slug: "gloves", title: "Gloves" }],
});
assert.deepEqual(highlight, {
  id: "sku_public",
  sku: "GLV 300/BX",
  title: "Nitrile exam gloves",
  slug: "nitrile-exam-gloves",
  imageUrl: "https://cdn.example/gloves.jpg",
  imageAlt: "Nitrile exam gloves",
  publicPrice: 12.85,
  compareAtPrice: 15,
  categorySlugs: ["gloves"],
});
const highlightJson = JSON.stringify(highlight);
for (const privateKey of ["wholesalePrice", "onHand", "reserved", "available"]) {
  assert.equal(highlightJson.includes(`"${privateKey}"`), false, privateKey);
}
assert.equal(highlightJson.includes("4.25"), false);
assert.equal(highlightJson.includes("900"), false);
assert.equal(highlightJson.includes("883"), false);
assert.equal(highlightJson.includes("17"), false);

for (const [raw, shown] of [
  ["HOSPECO PROWORKS® NITRILE EXAM GLOVES(cs)", "HOSPECO PROWORKS® NITRILE EXAM GLOVES"],
  ["Syringe 3CC Luer Lock Tip 100/BX(BX)", "Syringe 3CC Luer Lock Tip 100/BX"],
  ["Pfizer Bacteriostatic Water, 30 mL Vial – Vial (EA/1)", "Pfizer Bacteriostatic Water, 30 mL Vial – Vial"],
  ["Lactated Ringer's Injection (Rx)", "Lactated Ringer's Injection (Rx)"],
]) {
  assert.equal(
    parsePublicHighlight({ skuId: "s", sku: "S", title: raw, slug: "s", advertisedPrice: 1 })?.title,
    shown,
  );
}

assert.equal(parsePublicHighlight({ sku: "GLV", title: "Gloves" }), null);
assert.equal(
  parsePublicHighlight({
    skuId: "sku_public",
    sku: "GLV 300/BX",
    title: "Nitrile exam gloves",
    slug: "nitrile-exam-gloves",
    advertisedPrice: 12.85,
    retailPrice: 10,
  })?.compareAtPrice,
  null,
);

assert.equal(
  publicPromotionCopy(
    "10% off gloves this week. Retail is set by THS merchandising, not the WMS.",
  ),
  null,
);
assert.equal(publicPromotionCopy("Assign SKUs in the WMS catalog before publishing."), null);
assert.equal(publicPromotionCopy("Nitrile exam glove sale"), "Nitrile exam glove sale");

const saleItem = {
  distributionClass: "otc",
  skuId: "sku_public",
  sku: "GLV 300/BX",
  title: "Nitrile exam gloves",
  slug: "nitrile-exam-gloves",
  advertisedPrice: 11.99,
  retailPrice: 15,
};
const sale = publicSale(saleItem);
assert.ok(sale);
assert.equal(publicSale({ ...saleItem, advertisedPrice: 15 }), null);
assert.equal(publicSale({ ...saleItem, distributionClass: "provider_only" }), null);
const announcement = {
  brandName: "THS",
  defaultTitle: "THS",
  defaultDescription: null,
  announcementEnabled: true,
  announcementText: "Glove sale $12.85",
  announcementLabel: "Shop the sale",
  announcementHref: "/products/nitrile-exam-gloves?sku=GLV+300%2FBX",
  contactEmail: null,
  contactPhone: null,
};
const liveSale = async (skus: string[]) => {
  assert.deepEqual(skus, ["GLV 300/BX"]);
  return new Map([[sale.id, sale]]);
};
const current = await getAnnouncement(announcement, liveSale);
assert.ok(current);
assert.match(current.text, /\$11\.99/);
assert.doesNotMatch(current.text, /12\.85/);
assert.equal(current.ctaHref, "/products/nitrile-exam-gloves?sku=GLV%20300%2FBX");
assert.equal(await getAnnouncement(announcement, async () => new Map()), null);
for (const href of ["/search?q=nitrile+gloves", "/products", "/products/wrong?sku=GLV+300%2FBX"]) {
  assert.equal(await getAnnouncement({ ...announcement, announcementHref: href }, liveSale), null);
}

assert.deepEqual(productSectionState([], []), {
  mode: "shop-cta",
  href: "/products",
  label: "Shop supplies",
});
assert.deepEqual(
  productSectionState(
    [
      {
        id: "sku_public",
        sku: "GLV 300/BX",
        title: "Nitrile exam gloves",
        slug: "nitrile-exam-gloves",
        imageUrl: null,
        imageAlt: "Nitrile exam gloves",
        publicPrice: 12.85,
        compareAtPrice: null,
        categorySlugs: [],
      },
    ],
    [],
  ),
  { mode: "grid" },
);

for (const assetPath of marketingAssetPaths()) {
  const filePath = path.join(appRoot, "public", assetPath);
  assert.equal(existsSync(filePath), true, assetPath);
}

const packageJson: unknown = JSON.parse(
  readFileSync(path.join(appRoot, "package.json"), "utf8"),
);
assert.equal(isRecord(packageJson), true);
if (!isRecord(packageJson) || !isRecord(packageJson.dependencies) || !isRecord(packageJson.scripts)) {
  throw new Error("Marketing package.json is missing dependencies or scripts.");
}
assert.equal(packageJson.dependencies.next, "16.2.9");
assert.equal(packageJson.dependencies.react, "19.2.4");
assert.equal(packageJson.dependencies["react-dom"], "19.2.4");
assert.equal(Object.hasOwn(packageJson.dependencies, "@clerk/nextjs"), false);
assert.equal(Object.hasOwn(packageJson.dependencies, "square"), false);
assert.equal(packageJson.scripts.dev, "next dev --port 3002");

const forbiddenSource = /@clerk\/|from ["']square["']|SHIPSTATION_|SQUARE_|CLERK_/;
const cookieSource = /cookies\(/;
for (const filePath of sourceFiles(appRoot)) {
  const source = readFileSync(filePath, "utf8");
  assert.equal(forbiddenSource.test(source), false, filePath);
  const draftCookieRoute = filePath.includes(`${path.sep}app${path.sep}api${path.sep}draft-mode${path.sep}`);
  if (!draftCookieRoute) {
    assert.equal(cookieSource.test(source), false, filePath);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === "node_modules" ||
      entry.name === ".next" ||
      entry.name === "public" ||
      entry.name === "scripts"
    ) {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...sourceFiles(fullPath));
      continue;
    }
    if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      files.push(fullPath);
    }
  }
  return files;
}

console.log("marketing public boundaries ok");
