import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_CORE || "playwright-core"
);
const baseline = JSON.parse(
  readFileSync(new URL("./evidence/care-links.json", import.meta.url)),
);
const practicePages = new Set(baseline.flatMap((row) => row.sources));
assert.equal(practicePages.size, 9);
assert.equal(baseline.length, 121);
const marketing = "http://localhost:3002";
const shop = "http://localhost:3000";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
});
const viewport = { width: 390, height: 844 };
const results = [];
const errors = [];
try {
  const page = await browser.newPage({
    viewport,
    isMobile: true,
    hasTouch: true,
  });
  const refs = new Map();
  for (const src of practicePages) {
    const r = await page.goto(marketing + "/" + src, {
      waitUntil: "domcontentloaded",
    });
    assert.equal(r.status(), 200, src);
    const urls = await page
      .locator("main a")
      .evaluateAll((els) => els.map((e) => e.href));
    for (const href of urls) {
      const url = new URL(href);
      if (url.origin !== shop) continue;
      const path = url.pathname + url.search;
      if (!refs.has(path)) refs.set(path, new Set());
      refs.get(path).add(src);
    }
  }
  for (const row of baseline) {
    for (const src of row.sources)
      if (!refs.get(row.path)?.has(src))
        errors.push(src + " missing " + row.path);
  }
  const paths = Array.from(refs.keys());
  async function check() {
    const p = await browser.newPage({
      viewport,
      isMobile: true,
      hasTouch: true,
    });
    while (paths.length) {
      const path = paths.shift();
      const reference = baseline.find((row) => row.path === path);
      const detail = path.startsWith("/products/");
      try {
        const r = await p.goto(shop + path, {
          waitUntil: "domcontentloaded",
          timeout: 25000,
        });
        await p.locator("main h1").first().waitFor({ timeout: 7000 });
        if (detail) {
          await p.waitForFunction(
            () =>
              document
                .querySelector("main")
                ?.innerText.includes("No photo available") ||
              document.querySelector("main img")?.naturalWidth > 0,
            null,
            { timeout: 7000 },
          );
        }
        const data = await p.locator("main").evaluate((el) => {
          const t = el.innerText;
          return {
            heading: el.querySelector("h1").innerText.replaceAll("\n", " "),
            width: document.documentElement.scrollWidth,
            productLinks: el.querySelectorAll('a[href^="/products/"]').length,
            sku: t.match(/SKU\n([^\n]+)/)?.[1] ?? null,
            noPhoto: t.includes("No photo available"),
            add: t.includes("Add to cart"),
            restricted: /prescription|Rx: licensed/i.test(t),
          };
        });
        if (r.status() !== 200 || data.width > viewport.width)
          errors.push(path + " status or overflow");
        if (detail) {
          if (reference?.sku && data.sku !== reference.sku)
            errors.push(path + " changed SKU");
          if (!data.add && !data.restricted)
            errors.push(path + " missing purchase action");
        } else if (!data.productLinks) errors.push(path + " empty list");
        results.push({
          path,
          sources: [...refs.get(path)].sort(),
          status: r.status(),
          ...data,
        });
      } catch (e) {
        errors.push(path + " " + e.message.split("\n")[0]);
      }
    }
  }
  await Promise.all([check(), check(), check()]);
  results.sort((a, b) => a.path.localeCompare(b.path));
  console.log(
    JSON.stringify(
      { practicePages: practicePages.size, errors, results },
      null,
      2,
    ),
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
