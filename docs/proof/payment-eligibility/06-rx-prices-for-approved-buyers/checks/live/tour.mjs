// Live checks A, B, C from issue 06 against a production build on BASE.
//   node tour.mjs <out-dir>
// C runs first so its real Add to cart request can be replayed as A and B.
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const base = process.env.BASE ?? "http://localhost:3000";
const out = process.argv[2];
mkdirSync(out, { recursive: true });
const RX_SLUG = "ceftriaxone-1-g-single-dose-vial-10-box";
const RX = `/products/${RX_SLUG}`;
const PRICE = "$25.40";
const ACCOUNTS = {
  norx: "council-tour-checkout-norx+clerk_test@example.com",
  rx: "council-tour-checkout-rx+clerk_test@example.com",
};

const lines = [];
const note = (line) => {
  lines.push(line);
  console.log(line);
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium", headless: true });

async function persona() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
  return { context, page: await context.newPage() };
}

async function signIn(page, email) {
  await page.goto(`${base}/sign-in`);
  const identifier = page.locator('input[name="identifier"]');
  await identifier.waitFor({ timeout: 30000 });
  await identifier.fill(email);
  await page.getByRole("button", { name: /^continue$/i }).click();
  // Clerk dev test addresses go straight to an email code step.
  const code = page.getByLabel("Enter verification code");
  await code.waitFor({ timeout: 30000 });
  await code.click();
  await page.keyboard.type("424242", { delay: 80 });
  await page
    .waitForURL((url) => !url.pathname.startsWith("/sign-in"), { timeout: 60000 })
    .catch(async (error) => {
      await page.screenshot({ path: `${out}/signin-failure.png` });
      throw error;
    });
  await page.waitForLoadState("networkidle", { timeout: 60000 }).catch(() => {});
}

async function readRxRoute(page) {
  return await page.evaluate(async (slug) => {
    const response = await fetch(`/member/rx-products?slug=${slug}`, { cache: "no-store" });
    return { status: response.status, body: response.ok ? await response.json() : null };
  }, RX_SLUG);
}

async function productPage(page, label, { waitForPrice = false } = {}) {
  const routeCall = page
    .waitForResponse((response) => response.url().includes("/member/rx-products"), { timeout: 15000 })
    .then(async (response) => ({ status: response.status(), body: await response.json() }))
    .catch(() => null);
  await page.goto(`${base}${RX}`);
  await page.waitForLoadState("networkidle");
  const route = await routeCall;
  if (waitForPrice) await page.getByText(PRICE, { exact: true }).first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(500);
  const text = await page.locator("main").innerText();
  const facts = {
    memberRouteCalledByPage: route ? { status: route.status, bySlug: Object.keys(route.body.bySlug ?? {}) } : "not called",
    rxOnlyNotice: text.includes("Rx: licensed practitioners only"),
    prescriptionAccessLinks: await page.locator("main").getByRole("link", { name: "Prescription access" }).count(),
    priceShown: text.includes(PRICE),
    addToCartButtons: await page.getByRole("button", { name: /add to cart/i }).count(),
  };
  await page.screenshot({ path: `${out}/${label}.png` });
  note(`${label} ${JSON.stringify(facts)}`);
  return facts;
}

async function replayAdd(page, label, action) {
  const replay = await page.evaluate(async (request) => {
    const response = await fetch(request.url, { method: "POST", headers: request.headers, body: request.body });
    return { status: response.status, text: await response.text() };
  }, action);
  const refused = replay.text.includes("Rx: licensed practitioners only");
  const added = /"ok":true/.test(replay.text);
  note(`${label} replayed Add to cart server action: http=${replay.status} refused=${refused} added=${added}`);
  return { refused, added };
}

const results = {};

// C. A user of a client approved for TX sees the price, adds the product, and reaches checkout.
{
  const { context, page } = await persona();
  await signIn(page, ACCOUNTS.rx);
  let action = null;
  page.on("request", (request) => {
    const headers = request.headers();
    if (request.method() === "POST" && headers["next-action"] && !action) {
      action = {
        url: request.url(),
        headers: Object.fromEntries(
          ["next-action", "content-type", "accept", "next-router-state-tree"].flatMap((key) => (headers[key] ? [[key, headers[key]]] : [])),
        ),
        body: request.postData(),
      };
    }
  });
  results.c = await productPage(page, "c-rx-approved-product", { waitForPrice: true });
  results.cRoute = await readRxRoute(page);
  note(`c-rx-approved direct /member/rx-products: http=${results.cRoute.status} price=${results.cRoute.body?.bySlug?.[RX_SLUG]?.price ?? "none"}`);
  await page.getByRole("button", { name: /add to cart/i }).first().click();
  await page.getByText(/added to cart/i).first().waitFor({ state: "attached", timeout: 15000 });
  note(`c-rx-approved Add to cart: action captured=${action !== null}`);
  await page.goto(`${base}/checkout`);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500);
  const checkout = await page.locator("main").innerText();
  results.cCheckout = {
    path: new URL(page.url()).pathname,
    ceftriaxone: /ceftriaxone/i.test(checkout),
    price: checkout.includes(PRICE),
    bankTransfer: /bank transfer/i.test(checkout),
  };
  await page.screenshot({ path: `${out}/c-rx-approved-checkout.png`, fullPage: true });
  note(`c-rx-approved checkout ${JSON.stringify(results.cCheckout)}`);
  results.action = action;
  await context.close();
}

// A. Signed out.
{
  const { context, page } = await persona();
  results.a = await productPage(page, "a-signed-out-product");
  if (results.action) results.aReplay = await replayAdd(page, "a-signed-out", results.action);
  await context.close();
}

// B. A user of an approved member with no Rx approval.
{
  const { context, page } = await persona();
  await signIn(page, ACCOUNTS.norx);
  results.b = await productPage(page, "b-no-rx-product");
  results.bRoute = await readRxRoute(page);
  note(`b-no-rx direct /member/rx-products: http=${results.bRoute.status} bySlug=${JSON.stringify(results.bRoute.body?.bySlug ?? null)}`);
  if (results.action) results.bReplay = await replayAdd(page, "b-no-rx", results.action);
  await context.close();
}

await browser.close();

const pass = {
  A: !results.a.priceShown && results.a.addToCartButtons === 0 && results.a.rxOnlyNotice && results.a.memberRouteCalledByPage === "not called" && results.aReplay?.refused === true,
  B: !results.b.priceShown && results.b.addToCartButtons === 0 && results.b.rxOnlyNotice && results.b.prescriptionAccessLinks > 0 && Object.keys(results.bRoute.body?.bySlug ?? {}).length === 0 && results.bReplay?.refused === true,
  C: results.c.priceShown && results.c.addToCartButtons > 0 && !results.c.rxOnlyNotice && results.cCheckout.ceftriaxone && results.cCheckout.path === "/checkout",
};
note(`PASS ${JSON.stringify(pass)}`);
writeFileSync(`${out}/live-tour.txt`, `${lines.join("\n")}\n`);
process.exit(Object.values(pass).every(Boolean) ? 0 : 1);
