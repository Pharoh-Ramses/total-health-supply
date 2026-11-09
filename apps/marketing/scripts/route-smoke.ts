import assert from "node:assert/strict";

import {
  marketingCanonical,
  readOrigin,
  defaultMarketingOrigin,
  defaultShopOrigin,
} from "../lib/origins";
import { marketingAssetPaths, marketingRoutes } from "../lib/routes";

const base = readOrigin(process.env.SMOKE_BASE, defaultMarketingOrigin);
const shop = readOrigin(process.env.NEXT_PUBLIC_SHOP_URL, defaultShopOrigin);

const contactPage = await fetch(`${base}/contact`, { redirect: "follow" });
const contactHtml = await contactPage.text();
assert.equal(contactPage.status, 200);
assert.equal(canonicalHref(contactHtml), marketingCanonical("/contact", base));
assert.equal(contactHtml.includes("Assign SKUs in the WMS"), false);

const home = await fetch(`${base}/`);
const homeHtml = await home.text();
assert.equal(home.status, 200, "marketing home fallback");
assert.equal(homeHtml.includes("Assign SKUs in the WMS"), false);
assert.match(homeHtml, new RegExp(`action="${shop}/search"`));
assert.match(homeHtml, /name="q"/);

for (const route of marketingRoutes()) {
  const response = await fetch(`${base}${route.path}`);
  assert.equal(response.status, 200, route.path);
  assert.equal(
    canonicalHref(await response.text()),
    marketingCanonical(route.path, base),
    route.path,
  );
}

const missing = await fetch(`${base}/not-a-marketing-page`);
assert.equal(missing.status, 404);

for (const assetPath of marketingAssetPaths()) {
  const response = await fetch(`${base}${assetPath}`);
  assert.equal(response.status, 200, assetPath);
  const type = response.headers.get("content-type") ?? "";
  if (assetPath.endsWith(".svg")) assert.match(type, /svg/);
  if (assetPath.endsWith(".png")) assert.match(type, /png/);
  if (assetPath.endsWith(".jpg")) assert.match(type, /jpeg/);
  await response.arrayBuffer();
}

const openGraph = await fetch(`${base}/opengraph-image`);
assert.equal(openGraph.status, 200);
assert.match(openGraph.headers.get("content-type") ?? "", /image\//);

const sitemap = await fetch(`${base}/sitemap.xml`);
assert.equal(sitemap.status, 200);
const sitemapBody = await sitemap.text();
assert.equal(sitemapBody.includes(marketingCanonical("/contact", base)), true);
assert.equal(
  sitemapBody.includes(marketingCanonical("/request-a-quote", base)),
  true,
);
assert.equal(
  sitemapBody.includes(marketingCanonical("/how-ordering-works", base)),
  true,
);
assert.equal(sitemapBody.includes(`${shop}/`), false);
assert.equal(sitemapBody.includes("/products"), false);

const robots = await fetch(`${base}/robots.txt`);
assert.equal(robots.status, 200);
const robotsBody = await robots.text();
assert.match(robotsBody, /Disallow:\s*\/products/);
assert.match(robotsBody, /Disallow:\s*\/cart/);
assert.match(robotsBody, /Disallow:\s*\/studio/);
assert.match(robotsBody, new RegExp(`Sitemap:\\s*${base}/sitemap\\.xml`));

const llms = await fetch(`${base}/llms.txt`);
assert.equal(llms.status, 200);
const llmsBody = await llms.text();
assert.match(llmsBody, /\/contact/);
assert.match(llmsBody, /\/request-a-quote/);
assert.match(llmsBody, /\/how-ordering-works/);
assert.match(llmsBody, new RegExp(`${shop}/search\\?q=`));

const intake = await fetch(`${base}/api/intake`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({}),
});
assert.equal(
  intake.status === 403 || intake.status === 503,
  true,
  `intake status ${intake.status}`,
);
const intakeBody: unknown = await intake.json();
assert.equal(
  isRecord(intakeBody) && typeof intakeBody.outcome === "string",
  true,
);

console.log("marketing route smoke ok");

function canonicalHref(html: string): string | null {
  const match = html.match(/<link[^>]*rel="canonical"[^>]*>/i);
  if (!match) return null;
  const href = match[0].match(/href="([^"]+)"/);
  return href?.[1] ?? null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
