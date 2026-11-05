import assert from "node:assert/strict";

import { marketingCanonical, readOrigin, defaultMarketingOrigin, defaultShopOrigin } from "../lib/origins";
import { marketingAssetPaths, marketingRoutes } from "../lib/routes";

const base = readOrigin(process.env.SMOKE_BASE, defaultMarketingOrigin);
const shop = readOrigin(process.env.NEXT_PUBLIC_SHOP_URL, defaultShopOrigin);

const routes = marketingRoutes();

for (const route of routes) {
  const url = route.path === "/" ? `${base}/` : `${base}${route.path}`;
  const response = await fetch(url, { redirect: "follow" });
  const html = await response.text();
  assert.equal(response.status, 200, `${url} status ${response.status}`);
  assert.match(response.headers.get("content-type") ?? "", /text\/html/, url);
  const canonical = canonicalHref(html);
  assert.equal(canonical, marketingCanonical(route.path, base), url);
  assert.equal(html.includes("Assign SKUs in the WMS"), false, url);
}

const home = await fetch(`${base}/`);
const homeHtml = await home.text();
assert.match(homeHtml, new RegExp(`action="${shop}/search"`));
assert.match(homeHtml, /name="q"/);
assert.match(homeHtml, /\$12\.85/);

const practice = await fetch(`${base}/urgent-care-solutions`);
const practiceHtml = await practice.text();
assert.match(practiceHtml, /Shop supplies/);
assert.match(practiceHtml, new RegExp(`href="${shop}/products"`));
assert.match(practiceHtml, /images\/practices\/urgent-care-solutions\.jpg/);

const privacy = await fetch(`${base}/privacy-policy`);
assert.match(await privacy.text(), /Privacy Policy/);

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
for (const route of routes) {
  assert.equal(sitemapBody.includes(marketingCanonical(route.path, base)), true, route.path);
}
assert.equal(sitemapBody.includes(`${shop}/`), false);
assert.equal(sitemapBody.includes("/products"), false);

const robots = await fetch(`${base}/robots.txt`);
assert.equal(robots.status, 200);
const robotsBody = await robots.text();
assert.match(robotsBody, /Disallow:\s*\/products/);
assert.match(robotsBody, /Disallow:\s*\/cart/);
assert.match(robotsBody, new RegExp(`Sitemap:\\s*${base}/sitemap\\.xml`));

const llms = await fetch(`${base}/llms.txt`);
assert.equal(llms.status, 200);
const llmsBody = await llms.text();
assert.match(llmsBody, /\/urgent-care-solutions/);
assert.match(llmsBody, new RegExp(`${shop}/search\\?q=`));

const contact = await fetch(`${base}/api/contact`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    name: "Route smoke",
    email: "smoke@example.com",
    message: "Marketing route smoke. Do not deliver.",
  }),
});
assert.equal(contact.status, 200);
const contactBody: unknown = await contact.json();
assert.equal(isRecord(contactBody) && contactBody.ok === true, true);

console.log(`marketing route smoke ok ${routes.length} routes`);

function canonicalHref(html: string): string | null {
  const match = html.match(/<link[^>]*rel="canonical"[^>]*>/i);
  if (!match) return null;
  const href = match[0].match(/href="([^"]+)"/);
  return href?.[1] ?? null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
