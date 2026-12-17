import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_CORE || "playwright-core"
);
const baseline = JSON.parse(
  readFileSync(new URL("./evidence/care-links.json", import.meta.url)),
);
const origin = "http://localhost:3002";
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
});
const skus = ["DUK 6412", "MCK 58-204"];
const cart = async (p) => {
  await p.goto(origin + "/cart", { waitUntil: "domcontentloaded" });
  await p.getByText("Order summary").first().waitFor();
  await p.waitForLoadState("load");
  await p.waitForTimeout(550);
};
const field = (page, sku) =>
  page
    .locator("main li")
    .filter({ hasText: sku })
    .getByRole("spinbutton")
    .first();
try {
  const context = await b.newContext();
  const pages = await Promise.all([context.newPage(), context.newPage()]);
  await Promise.all(
    pages.map(async (p, i) => {
      p.setDefaultTimeout(9000);
      await p.goto(origin + "/search?q=" + encodeURIComponent(skus[i]), {
        waitUntil: "domcontentloaded",
      });
      await p
        .locator("main")
        .getByText(skus[i], { exact: true })
        .first()
        .waitFor();
      await p.route("**/products/**", async (r) => {
        if (r.request().method() === "POST") await p.waitForTimeout(400);
        await r.continue();
      });
    }),
  );
  await Promise.all(
    pages.map(async (p) => {
      await p
        .getByRole("button", { name: "Add to cart", exact: true })
        .first()
        .click();
      await p.locator("button[data-status=added]").first().waitFor();
    }),
  );
  await Promise.all(pages.map(cart));
  const [p, q] = pages;
  for (const sku of skus) assert.equal(await field(p, sku).inputValue(), "1");
  console.log(
    "PASS Two simultaneous first adds in separate tabs survived reload",
  );
  await field(p, skus[0]).fill("3");
  await field(p, skus[0]).press("Enter");
  await p
    .getByRole("link", { name: /Cart, 4/ })
    .first()
    .waitFor();
  await field(q, skus[0]).fill("4");
  await field(q, skus[0]).press("Enter");
  await q
    .getByText(/changed in another tab/)
    .first()
    .waitFor();
  await cart(q);
  assert.equal(await field(q, skus[0]).inputValue(), "3");
  console.log(
    "PASS An older tab could not replace a saved quantity and displayed a refresh instruction",
  );
  const legacy = await b.newContext();
  const lines = skus.map((sku, i) => {
    const row = baseline.find((x) => x.sku === sku);
    return {
      key: sku + ":one_time",
      productId: sku,
      slug: row.path.split("/").pop(),
      title: row.heading,
      sku,
      variationWooCommerceId: null,
      quantity: i ? 2.5 : 3,
      purchaseType: "one_time",
      subscriptionFrequency: null,
    };
  });
  await legacy.addCookies([
    {
      name: "ths-cart",
      url: origin,
      value: encodeURIComponent(JSON.stringify({ items: lines })),
    },
  ]);
  const r = await legacy.newPage();
  r.setDefaultTimeout(8000);
  await cart(r);
  await r
    .getByText(/previous quantity was invalid/)
    .first()
    .waitFor();
  assert.equal(
    await r.getByRole("link", { name: "Check out", exact: true }).count(),
    0,
  );
  assert.equal(await field(r, skus[0]).inputValue(), "3");
  await field(r, skus[1]).fill("2");
  await field(r, skus[1]).press("Enter");
  await r
    .getByRole("link", { name: "Check out", exact: true })
    .first()
    .waitFor();
  await cart(r);
  assert.equal(await field(r, skus[0]).inputValue(), "3");
  assert.equal(await field(r, skus[1]).inputValue(), "2");
  console.log(
    "PASS A legacy JSON cart kept both lines, required a corrected quantity, then preserved three and two after reload",
  );
} finally {
  await b.close();
}
