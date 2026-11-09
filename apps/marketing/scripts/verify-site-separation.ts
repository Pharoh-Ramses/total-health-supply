import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

import {
  marketingCodePaths,
  marketingPolicyPages,
  marketingPracticePages,
  readLinkOrigins,
  resolveShopHref,
} from "@ths/site-routing";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const next = path.join(root, "node_modules/next/dist/bin/next");
const evidence = await mkdtemp(path.join(os.tmpdir(), "ths-separation-"));
const children = new Set<ChildProcess>();
const checks: string[] = [];
const hook = path.join(evidence, "sanity-fixture.cjs");
const marketingPort = await freePort();
const shopPort = await freePort();
const marketing = `http://127.0.0.1:${marketingPort}`;
const shop = `http://127.0.0.1:${shopPort}`;

await writeFile(
  hook,
  `
const originalFetch = globalThis.fetch;
const documents = {
  "urgent-care-solutions": {
    _id: "fixture-practice", _type: "practicePage", title: "CMS practice override",
    slug: "urgent-care-solutions", seo: { title: "CMS practice metadata" },
    sections: [{ _key: "hero", _type: "hero", heading: "CMS practice override",
      primaryLink: { label: "CMS shop CTA", destination: "shop", shopPath: "/products?source=editorial" } }]
  },
  "privacy-policy": {
    _id: "fixture-policy", _type: "policyPage", title: "CMS private policy override",
    slug: "privacy-policy", seo: { noIndex: true },
    sections: [{ _key: "hero", _type: "hero", heading: "CMS private policy override" }]
  }
};
globalThis.fetch = async function(input, init) {
  const raw = typeof input === "string" || input instanceof URL ? String(input) : input.url;
  const url = new URL(raw);
  if (url.hostname === "ls1p5cep.api.sanity.io") {
    const query = url.searchParams.get("query") || "";
    const slug = JSON.parse(url.searchParams.get("$slug") || '""');
    const page = documents[slug] || null;
    const result = query.includes('"count":') ? { count: page ? 1 : 0, page } : {
      settings: null, home: null,
      pages: Object.values(documents).map(page => ({
        ...page, directoryLabel: page.title, noIndex: page.seo.noIndex === true,
        directoryOrder: 1, _updatedAt: "2026-01-01T00:00:00Z"
      }))
    };
    return Response.json({ result, ms: 1, query });
  }
  return originalFetch(input, init);
};
`,
);

function env(
  topology: "standalone" | "composite",
  app: "web" | "marketing",
): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    NODE_OPTIONS: `--require=${hook}`,
    THS_SITE_TOPOLOGY: topology,
    THS_SITE_INDEXING: "public",
    NEXT_PUBLIC_SITE_URL:
      topology === "composite" || app === "marketing" ? marketing : shop,
    NEXT_PUBLIC_MARKETING_URL: marketing,
    NEXT_PUBLIC_SHOP_URL: topology === "composite" ? marketing : shop,
    SHOP_UPSTREAM_ORIGIN: shop,
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: `pk_test_${Buffer.from("clerk.local$").toString("base64")}`,
  };
}

function start(
  args: string[],
  app: "web" | "marketing",
  topology: "standalone" | "composite",
) {
  const log = path.join(evidence, `${topology}-${app}-${args[0]}.log`);
  const output = createWriteStream(log);
  const child = spawn(process.execPath, [next, ...args], {
    cwd: path.join(root, "apps", app),
    env: env(topology, app),
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.add(child);
  child.stdout.pipe(output);
  child.stderr.pipe(output);
  child.once("exit", () => {
    children.delete(child);
    output.end();
  });
  return { child, log };
}

async function build(
  app: "web" | "marketing",
  topology: "standalone" | "composite",
) {
  const { child, log } = start(["build"], app, topology);
  const code = await new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
  assert.equal(code, 0, `build failed, see ${log}`);
  checks.push(`${topology} ${app} production build`);
}

async function serve(
  app: "web" | "marketing",
  topology: "standalone" | "composite",
) {
  const port = app === "web" ? shopPort : marketingPort;
  const running = start(
    ["start", "--hostname", "127.0.0.1", "--port", String(port)],
    app,
    topology,
  );
  for (let attempt = 0; attempt < 100; attempt++) {
    assert.equal(
      running.child.exitCode,
      null,
      `server exited, see ${running.log}`,
    );
    const ready = await fetch(`http://127.0.0.1:${port}/robots.txt`).catch(
      () => null,
    );
    if (ready) return running.child;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`server did not start, see ${running.log}`);
}

async function stop(child: ChildProcess) {
  if (child.exitCode !== null) return;
  const exited = new Promise<void>((resolve) =>
    child.once("exit", () => resolve()),
  );
  child.kill("SIGTERM");
  await exited;
}

async function get(origin: string, pathname: string) {
  const response = await fetch(`${origin}${pathname}`, { redirect: "manual" });
  return { response, text: await response.text() };
}

async function files(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) =>
      entry.isDirectory()
        ? files(path.join(directory, entry.name))
        : Promise.resolve([path.join(directory, entry.name)]),
    ),
  );
  return nested.flat();
}

async function browserOrigins(topology: "standalone" | "composite") {
  for (const app of ["web", "marketing"] as const) {
    const chunks = await files(
      path.join(root, `apps/${app}/.next/static/chunks`),
    );
    const sources = await Promise.all(
      chunks
        .filter((file) => file.endsWith(".js"))
        .map((file) => readFile(file, "utf8")),
    );
    const expression = sources
      .join("\n")
      .match(
        /\{NEXT_PUBLIC_MARKETING_URL:[^{}]+NEXT_PUBLIC_THS_SITE_TOPOLOGY:[^{}]+?\}/,
      )?.[0];
    assert.ok(
      expression,
      "shop browser bundle must contain the explicit public env object",
    );
    assert.equal(
      expression.includes("process.env"),
      false,
      "browser origin values must be compiled literals",
    );
    const compiled: unknown = runInNewContext(`(${expression})`);
    assert.ok(isEnvironment(compiled));
    const origins = readLinkOrigins(
      compiled,
      app === "web" ? "shop" : "marketing",
    );
    assert.equal(origins.marketing, marketing);
    assert.equal(origins.shop, topology === "composite" ? marketing : shop);
    for (const pathname of marketingCodePaths) {
      assert.equal(
        resolveShopHref(`${pathname}?campaign=1#form`, origins),
        `${topology === "composite" ? "" : marketing}${pathname}?campaign=1#form`,
      );
    }
  }
  checks.push(
    `${topology} actual browser bundle origins and editorial link resolution`,
  );
}

async function verify(topology: "standalone" | "composite") {
  const home = await get(marketing, "/");
  assert.equal(home.response.status, 200);
  assert.match(home.text, /Medical supplies for clinics/);
  assert.match(
    home.text,
    new RegExp(
      `action="${topology === "composite" ? marketing : shop}/search"`,
    ),
  );
  const shopHome = await get(shop, "/");
  assert.equal(shopHome.response.status, 200);
  assert.match(shopHome.text, /Order medical supplies/);
  assert.doesNotMatch(
    shopHome.text,
    /id="shop-by-practice"|practice-hero-heading|home-hero-heading/,
  );
  const logo = shopHome.text.match(
    /<a\b[^>]*aria-label="Total Health Supply"[^>]*>/,
  )?.[0];
  assert.ok(logo, "shop brand logo link exists");
  assert.ok(
    logo.includes(`href="${topology === "composite" ? "/" : marketing}"`),
    "shop brand logo opens marketing home",
  );
  for (const pathname of marketingCodePaths) {
    const legacy = await get(shop, `${pathname}?campaign=legacy`);
    assert.equal(legacy.response.status, 307, `shop ${pathname}`);
    assert.equal(
      legacy.response.headers.get("location"),
      `${marketing}${pathname}?campaign=legacy`,
    );
    const page = await get(marketing, pathname);
    assert.equal(page.response.status, 200, `marketing ${pathname}`);
    assert.ok(
      page.text.includes(`rel="canonical" href="${marketing}${pathname}"`),
      pathname,
    );
    if (
      pathname.endsWith("-solutions") &&
      pathname !== "/urgent-care-solutions"
    ) {
      assert.match(page.text, /practice-hero-heading/);
      const hero = page.text.match(
        /<section\b[^>]*aria-labelledby="practice-hero-heading"[^>]*>[\s\S]*?<\/section>/,
      )?.[0];
      assert.ok(hero, "fallback practice hero exists");
      const catalogCta = Array.from(hero.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g))
        .map((match) => match[0])
        .find((anchor) => anchor.includes(
          `href="${topology === "composite" ? marketing : shop}/products"`,
        ));
      assert.ok(catalogCta, "fallback hero has a catalog CTA");
      assert.match(catalogCta, />[^<]*\S[^<]*<\/a>/, "catalog CTA has visible text");
    }
  }
  const override = await get(marketing, "/urgent-care-solutions");
  assert.match(override.text, /CMS practice override/);
  assert.match(override.text, /CMS practice metadata/);
  assert.ok(
    override.text.includes(
      `href="${topology === "composite" ? marketing : shop}/products?source=editorial"`,
    ),
  );
  const policy = await get(marketing, "/privacy-policy");
  assert.match(policy.text, /CMS private policy override/);
  assert.match(policy.text, /content="noindex/);
  for (const pathname of ["/sitemap.xml", "/llms.txt"]) {
    const discovery = await get(marketing, pathname);
    for (const { slug } of marketingPracticePages)
      assert.ok(
        discovery.text.includes(`${marketing}/${slug}`),
        `${pathname} ${slug}`,
      );
    for (const { slug } of marketingPolicyPages.filter(
      ({ slug }) => slug !== "privacy-policy",
    ))
      assert.ok(discovery.text.includes(`${marketing}/${slug}`));
    assert.equal(
      discovery.text.includes(`${marketing}/privacy-policy`),
      false,
      "CMS noIndex suppresses fallback discovery",
    );
    const shopDiscovery = await get(shop, pathname);
    assert.doesNotMatch(
      shopDiscovery.text,
      /\/medspa-solutions|\/privacy-policy|\/fulfillment-policy-page/,
    );
  }
  assert.equal((await get(shop, "/not-a-marketing-page")).response.status, 404);
  assert.equal(
    (await get(marketing, "/not-a-marketing-page")).response.status,
    404,
  );
  assert.equal(
    (await get(marketing, "/products")).response.status,
    topology === "composite" ? 200 : 404,
  );
  for (const pathname of [
    "/products",
    "/categories",
    "/search?q=gloves",
    "/cart",
  ]) {
    assert.equal((await get(shop, pathname)).response.status, 200, pathname);
  }
  const prefixed = topology === "composite" ? "/shop-static" : "";
  assert.ok(shopHome.text.includes(`${prefixed}/_next/static/`));
  const chunk = shopHome.text.match(
    new RegExp(`${prefixed}/_next/static/[^" ]+\\.js`),
  )?.[0];
  assert.ok(chunk);
  assert.equal(
    (await get(topology === "composite" ? marketing : shop, chunk)).response
      .status,
    200,
  );
  await browserOrigins(topology);
  checks.push(
    `${topology} HTTP ownership, redirects, fallbacks, CMS overrides, metadata, discovery, commerce, and chunks`,
  );
}

function isEnvironment(input: unknown): input is Record<string, string> {
  return (
    typeof input === "object" &&
    input !== null &&
    !Array.isArray(input) &&
    Object.values(input).every((value) => typeof value === "string")
  );
}

async function freePort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}

try {
  for (const topology of ["standalone", "composite"] as const) {
    console.log(`Building ${topology} apps. Logs ${evidence}`);
    await Promise.all([build("web", topology), build("marketing", topology)]);
    const servers = await Promise.all([
      serve("web", topology),
      serve("marketing", topology),
    ]);
    await verify(topology);
    await Promise.all(servers.map(stop));
    console.log(`${topology} separation verified`);
  }
  console.log(checks.join("\n"));
} finally {
  await Promise.all(Array.from(children, stop));
  await writeFile(
    path.join(evidence, "checks.json"),
    JSON.stringify({ marketing, shop, checks }, null, 2),
  );
  console.log(`Evidence ${evidence}`);
}
