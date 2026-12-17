import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_CORE || "playwright-core"
);
const marketing = "http://localhost:3002";
const shop = process.argv.includes("--composite")
  ? marketing
  : "http://localhost:3000";
const inventory = readFileSync(
  new URL("./retest/illustrations.tsv", import.meta.url),
  "utf8",
)
  .trim()
  .split("\n")
  .slice(1)
  .map((row) => {
    const [sku, path, before, file] = row.split("\t");
    return {
      sku,
      path: path + "?sku=" + encodeURIComponent(sku),
      supplier: before === "Photo" || before === "Group photo",
      file: file && "/shop-static/product-illustrations/" + file,
    };
  });
assert.equal(new Set(inventory.map((row) => row.sku)).size, 279);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
});

async function checkCatalog(width) {
  const mobile = width === 390;
  const context = await browser.newContext({
    viewport: { width, height: 844 },
    isMobile: mobile,
    hasTouch: mobile,
  });
  const remaining = [...inventory];
  const errors = [];
  let photos = 0;
  let illustrations = 0;
  async function visit() {
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    while (remaining.length) {
      const { sku, path, supplier, file } = remaining.shift();
      try {
        const response = await page.goto(shop + path, {
          waitUntil: "domcontentloaded",
        });
        assert.equal(response.status(), 200);
        const main = page.getByRole("main");
        await main.getByText(sku, { exact: true }).first().waitFor();
        await page.waitForFunction(
          () => document.querySelector("main figure img")?.naturalWidth > 0,
        );
        const media = await main
          .locator("figure")
          .first()
          .evaluate((el) => ({
            url: el.querySelector("img").currentSrc,
            caption: el.querySelector("figcaption")?.innerText || "",
            width: document.documentElement.scrollWidth,
          }));
        assert.ok(media.width <= width, "page overflow");
        if (supplier) {
          assert.ok(
            !media.url.includes("product-illustrations/"),
            "supplier replaced",
          );
          assert.doesNotMatch(media.caption, /AI illustration/);
          photos++;
        } else {
          assert.equal(media.url, shop + file);
          assert.match(
            media.caption,
            /AI illustration.*packaging may look different/,
          );
          illustrations++;
        }
      } catch (error) {
        errors.push([sku, error.message.split("\n")[0]]);
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: 4 }, visit));
    console.log(shop, width, { photos, illustrations, errors });
    assert.deepEqual(errors, []);
    assert.equal(photos + illustrations, inventory.length);
  } finally {
    await context.close();
  }
}

async function checkShopping() {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(10000);
  const main = page.getByRole("main");
  const wipes = inventory.find((item) => item.sku === "8610__70513");
  await page.goto(shop + "/products");
  const card = main.locator("article").filter({ hasText: wipes.sku }).first();
  await card.getByText("AI illustration", { exact: true }).waitFor();
  assert.equal(
    await card.locator("img").evaluate((img) => img.currentSrc),
    shop + wipes.file,
  );
  await page.goto(marketing);
  const search = main.getByRole("searchbox").first();
  await search.fill(wipes.sku);
  await search.press("Enter");
  await page.waitForURL(
    (url) => url.origin === shop && url.searchParams.get("sku") === wipes.sku,
  );
  await main.getByText(wipes.sku, { exact: true }).first().waitFor();
  await main.getByText("AI illustration", { exact: true }).waitFor();
  const updated = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      r.url().startsWith(shop + "/products/"),
  );
  await main
    .getByRole("button", { name: "Add to cart", exact: true })
    .first()
    .click();
  assert.ok((await updated).ok());
  await page.goto(shop + "/cart");
  const thumbnail = main.locator("img[alt^='AI illustration of ']").first();
  await thumbnail.waitFor();
  await main.getByText("AI", { exact: true }).first().waitFor();
  assert.equal(
    await thumbnail.evaluate((img) => img.currentSrc),
    shop + wipes.file,
  );
  console.log("PASS grid, marketing search, product detail and cart thumbnail");

  const group = inventory.find((row) => row.supplier && row.file);
  await page.route("**/_next/image?**", (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.goto(shop + group.path);
  await main.getByText("AI illustration", { exact: true }).waitFor();
  assert.equal(
    await main.locator("figure img").evaluate((img) => img.currentSrc),
    shop + group.file,
  );
  await page.route(shop + wipes.file, (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.goto(shop + wipes.path);
  await main.getByText("No photo available", { exact: true }).waitFor();
  assert.ok((await main.innerText()).includes(wipes.sku));
  assert.equal(await main.locator("figure img").count(), 0);
  console.log(
    "PASS simulated missing group photo and unavailable illustration",
  );
}

try {
  for (const width of [390, 1366]) await checkCatalog(width);
  await checkShopping();
} finally {
  await browser.close();
}
