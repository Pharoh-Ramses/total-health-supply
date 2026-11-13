const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('/tmp/ths-ui-verifier/node_modules/playwright-core');
const { parse } = require('../../node_modules/dotenv');

const root = path.resolve(__dirname, '../..');
const env = parse(fs.readFileSync(path.join(root, 'apps/web/.env.local')));
const fixture = JSON.parse(fs.readFileSync('/tmp/account-portal-fixture.json'));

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
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.goto('http://localhost:3020/sign-in');
    await page.waitForFunction(() => window.Clerk?.loaded, { timeout: 45000 });
    await page.evaluate(async token => {
      const signIn = await window.Clerk.client.signIn.create({ strategy: 'ticket', ticket: token });
      await window.Clerk.setActive({ session: signIn.createdSessionId });
    }, ticket.token);
    await page.goto('http://localhost:3020/account');
    await page.locator('h1').waitFor({ timeout: 45000 });
    assert(!(await page.locator('body').innerText()).includes('Something went wrong'));
    await page.screenshot({ path: path.join(__dirname, 'before-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: path.join(__dirname, 'before-mobile.png'), fullPage: true });
    await page.context().storageState({ path: '/tmp/account-dashboard-browser-state.json' });
    fs.chmodSync('/tmp/account-dashboard-browser-state.json', 0o600);
    console.log('Captured authenticated account baseline. Heading:', await page.locator('h1').innerText());
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
