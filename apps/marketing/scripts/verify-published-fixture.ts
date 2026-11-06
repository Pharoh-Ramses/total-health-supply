import assert from "node:assert/strict";

import { SYNTHETIC_FAQ_ANSWER, SYNTHETIC_SLUG } from "../lib/cms/import-plan";

const origin = process.env.MARKETING_BASE_URL ?? "http://localhost:3002";
const page = await fetch(new URL(`/${SYNTHETIC_SLUG}`, origin));
assert.equal(page.status, 200, "The published fixture must render without authentication.");
const html = await page.text();
assert.equal(html.includes(SYNTHETIC_FAQ_ANSWER), true);
assert.match(html, /name="robots"[^>]*content="[^"]*noindex/);

const sitemap = await fetch(new URL("/sitemap.xml", origin));
assert.equal(sitemap.status, 200);
assert.equal((await sitemap.text()).includes(SYNTHETIC_SLUG), false);

const preview = await fetch(new URL("/api/draft-mode/enable", origin), { redirect: "manual" });
assert.equal([401, 503].includes(preview.status), true, "Missing preview capability must be refused.");
assert.equal(preview.headers.has("set-cookie"), false);
console.log("Published fixture renders anonymously, stays noindex, and cannot enable draft mode without a capability.");
