import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_CORE || "playwright-core"
);
const load = (name) =>
  JSON.parse(
    readFileSync(new URL("./evidence/" + name + ".json", import.meta.url)),
  );
const pages = load("care-links");
const pairs = load("permalinks");
const marketing = "http://localhost:3002";
const shop = process.argv.includes("--composite")
  ? marketing
  : "http://localhost:3000";
const origins = new Set([marketing, shop]);
const skus = [
  "DUK 6412",
  "55095",
  "P751018",
  "MCK 58-204",
  "99982",
  "DUK 9006",
  "368650",
  "BD 367283",
  "366704",
];
const products = skus.map((sku) => {
  const matches = pages.filter((p) => p.sku === sku);
  assert.equal(matches.length, 1, "Expected one product for " + sku);
  return matches[0].path;
});
assert.equal(pairs.length, 75);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1366, height: 840 } });
page.setDefaultTimeout(6000);
const main = page.getByRole("main");
const go = async (url) => {
  const response = await page.goto(url, {
    waitUntil: "domcontentloaded",
    timeout: 20000,
  });
  assert.ok(response, "No HTTP response for " + url);
  return response.status();
};
const failures = [];
function record(name, passed, observation) {
  console.log(passed ? "PASS" : "FAIL", name, observation);
  if (!passed) failures.push(name);
}
try {
  for (const [i, sku] of skus.entries()) {
    assert.equal(await go(marketing), 200);
    const search = main.getByRole("searchbox").first();
    await search.fill(sku);
    if (i % 2 === 0) await search.press("Enter");
    else
      await main
        .getByRole("button", { name: "Search", exact: true })
        .first()
        .click();
    await page.waitForURL((url) => url.origin === shop && url.pathname !== "/");
    await main.locator("h1").first().waitFor();
    const target = new URL(page.url());
    const exactDetail =
      target.pathname === products[i] &&
      target.searchParams.get("sku") === sku &&
      (await main.getByText(sku, { exact: true }).first().isVisible());
    record("Exact search " + sku, exactDetail, page.url());
  }
  const broken = [];
  for (const pair of pairs) {
    for (const origin of origins) {
      const code = await go(origin + pair.old);
      if (code !== 200 || new URL(page.url()).pathname !== pair.new) {
        broken.push([pair.old, origin, code]);
      }
    }
  }
  record(
    "Original paths reach the matching page",
    !broken.length,
    broken.length +
      " failures out of " +
      pairs.length * origins.size +
      " paths",
  );
  if (broken.length) console.log("Example", broken[0]);

  const fields = main.getByRole("spinbutton");
  for (const [i, path] of products.entries()) {
    assert.equal(await go(shop + path), 200);
    await main.getByText(skus[i], { exact: true }).first().waitFor();
    const action = page.waitForResponse(
      (r) => r.request().method() === "POST" && r.url().startsWith(shop + path),
    );
    await main
      .getByRole("button", { name: "Add to cart", exact: true })
      .first()
      .click();
    await (await action).finished();
    assert.equal(await go(shop + "/cart"), 200);
    await main.getByText("Order summary").waitFor();
    const lines = await fields.count();
    const persisted =
      lines === i + 1 && (await main.innerText()).includes(skus[i]);
    record(
      "Persist " + skus[i],
      persisted,
      lines + " lines, expected " + (i + 1),
    );
    if (!persisted) break;
  }
  for (const invalid of ["0", "2.5", "1000"]) {
    const field = fields.first();
    await field.fill(invalid);
    await field.press("Tab");
    await page.waitForTimeout(1000);
    const visible = await field.inputValue();
    await go(shop + "/cart");
    const stored = await fields.first().inputValue();
    const valid = stored === visible && stored === "1";
    record("Reconcile invalid quantity " + invalid, valid, { visible, stored });
  }
} finally {
  await browser.close();
}
if (failures.length) process.exitCode = 1;
