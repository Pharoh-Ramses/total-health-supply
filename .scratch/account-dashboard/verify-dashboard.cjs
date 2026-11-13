const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('/tmp/ths-ui-verifier/node_modules/playwright-core');
const { parse } = require('../../node_modules/dotenv');

const root = path.resolve(__dirname, '../..');
const env = parse(fs.readFileSync(path.join(root, 'apps/web/.env.local')));
const fixture = JSON.parse(fs.readFileSync('/tmp/account-portal-fixture.json'));
const origin = 'http://localhost:3020';

async function main() {
  assert(env.CLERK_SECRET_KEY.startsWith('sk_test_'));
  const response = await fetch('https://api.clerk.com/v1/sign_in_tokens', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: fixture.userId, expires_in_seconds: 600 }),
  });
  assert(response.ok, `Clerk test sign in failed with ${response.status}`);
  const ticket = await response.json();
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
  const evidence = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${origin}/sign-in`);
    await page.waitForFunction(() => window.Clerk?.loaded, { timeout: 45000 });
    await page.evaluate(async token => {
      const signIn = await window.Clerk.client.signIn.create({ strategy: 'ticket', ticket: token });
      await window.Clerk.setActive({ session: signIn.createdSessionId });
    }, ticket.token);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      for (const route of ['', '/products', '/orders', '/auto-reorders', '/practice', '/team', '/addresses', '/payments', '/settings']) {
        const response = await page.goto(`${origin}/account${route}`);
        assert.equal(response.status(), 200, `${route} HTTP response`);
        await page.locator('h1').first().waitFor({ timeout: 45000 });
        const text = await page.locator('body').innerText();
        assert(!text.includes('Something went wrong') && !text.includes('Account unavailable'), `${route || '/'} error boundary`);
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${route} overflow at ${width}`);
        evidence.push({ route: `/account${route}`, width, heading: await page.locator('h1').first().innerText(), status: 'PASS' });
        if (['', '/products', '/orders'].includes(route)) {
          await page.screenshot({ path: path.join(__dirname, `after-${route.slice(1) || 'overview'}-${width}.png`), fullPage: true });
        }
      }
    }
    assert.deepEqual(errors, [], 'Browser runtime errors');
    fs.writeFileSync(path.join(__dirname, 'browser-results.json'), JSON.stringify({ evidence, errors }, null, 2));
    console.log(`PASS ${evidence.length} authenticated account route/viewport checks. No page errors.`);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
