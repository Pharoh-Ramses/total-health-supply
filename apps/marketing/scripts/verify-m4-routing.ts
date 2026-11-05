import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "../../..");
const marketingDir = path.join(repoRoot, "apps/marketing");
const shopDir = path.join(repoRoot, "apps/web");
const evidenceDir = path.join(repoRoot, "docs/marketing-evidence/M4");
const privateDir = "/tmp/m4-routing";
const nextBin = path.join(repoRoot, "node_modules/next/dist/bin/next");
const hookPath = path.join(privateDir, "shop-request-log.cjs");
const shopRequestLog = path.join(privateDir, "shop-requests.log");

const PRODUCT_ID = "m4-local-synthetic";
const PRODUCT_TITLE = "M4 local synthetic glove";
const CART_KEY = `${PRODUCT_ID}:one_time`;
const SANITY_PROJECT = "ls1p5cep";
const SANITY_DATASET = "development";

const scrubbedKeys = [
  "AWS_ACCESS_KEY_ID",
  "AWS_ENDPOINT_URL_S3",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_SESSION_TOKEN",
  "CATALOG_ORIGIN",
  "CLERK_API_KEY",
  "CLERK_ENCRYPTION_KEY",
  "CLERK_SECRET_KEY",
  "CONTACT_EMAIL_FROM",
  "CONVEX_DEPLOY_KEY",
  "CONVEX_DEPLOYMENT",
  "CONVEX_DEPLOYMENT_TOKEN",
  "CONVEX_SELF_HOSTED_ADMIN_KEY",
  "CONVEX_SELF_HOSTED_URL",
  "CONVEX_SITE_URL",
  "CONVEX_URL",
  "DATABASE_URL",
  "INTAKE_ALLOWED_ORIGINS",
  "INTAKE_BEARER",
  "INTAKE_SITE_URL",
  "NEXT_PUBLIC_CONVEX_URL",
  "NEXT_PUBLIC_SQUARE_APPLICATION_ID",
  "NEXT_PUBLIC_SQUARE_LOCATION_ID",
  "POSTMARK_API_TOKEN",
  "RESEND_API_KEY",
  "SANITY_API_READ_TOKEN",
  "SANITY_API_WRITE_TOKEN",
  "SANITY_AUTH_TOKEN",
  "SANITY_REVALIDATE_SECRET",
  "SENTRY_AUTH_TOKEN",
  "SENDGRID_API_KEY",
  "SHIPSTATION_API_KEY",
  "SHIPSTATION_API_SECRET",
  "SHIPSTATION_STORE_ID",
  "SHIPSTATION_WAREHOUSE_ID",
  "SHIPSTATION_WEBHOOK_SECRET",
  "SQUARE_ACCESS_TOKEN",
  "SQUARE_WEBHOOK_SIGNATURE_KEY",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "VERCEL_OIDC_TOKEN",
] as const;

const keptEnv = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "TMPDIR",
  "TMP",
  "TEMP",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "NODE_EXTRA_CA_CERTS",
  "CURL_CA_BUNDLE",
  "REQUESTS_CA_BUNDLE",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "NO_PROXY",
  "ALL_PROXY",
  "http_proxy",
  "https_proxy",
  "no_proxy",
  "all_proxy",
  "XDG_CACHE_HOME",
  "XDG_CONFIG_HOME",
] as const;

type Check = { name: string; ok: boolean; detail: string };

const checks: Check[] = [];
const children: ChildProcess[] = [];
let publicOrigin = "";
let upstreamOrigin = "";
let failureExcerpt = "";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEncodeReply(value: unknown): value is (input: unknown) => Promise<unknown> {
  return typeof value === "function";
}

function redact(text: string): string {
  return text
    .replace(/sk_(?:test|live)_[A-Za-z0-9]+/g, "sk_[redacted]")
    .replace(/pk_(?:test|live)_[A-Za-z0-9+/=_-]+/g, "pk_[redacted]")
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/SG\.[A-Za-z0-9._-]+/g, "SG.[redacted]")
    .replace(/([?&](?:secret|token|password|api[_-]?key)=)[^&\s]+/gi, "$1[redacted]")
    .replace(/encryptionKey"\s*:\s*"[^"]+"/g, 'encryptionKey":"[redacted]"')
    .replace(/ths-cart=[^;\s]+/gi, "ths-cart=[redacted]");
}

function record(name: string, ok: boolean, detail: string): void {
  checks.push({ name, ok, detail: redact(detail) });
  if (!ok) console.error(`FAIL ${name}: ${redact(detail)}`);
  else console.log(`ok ${name}`);
}

function childEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { NODE_ENV: "production" };
  for (const key of keptEnv) {
    const value = process.env[key];
    if (value !== undefined) env[key] = value;
  }
  for (const key of scrubbedKeys) env[key] = "";
  env.NEXT_TELEMETRY_DISABLED = "1";
  env.THS_SITE_TOPOLOGY = "composite";
  env.NEXT_PUBLIC_THS_SITE_TOPOLOGY = "composite";
  env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = `pk_test_${Buffer.from("clerk.local$", "utf8").toString("base64")}`;
  env.NEXT_PUBLIC_CLERK_SIGN_IN_URL = "/sign-in";
  env.NEXT_PUBLIC_CLERK_SIGN_UP_URL = "/sign-up";
  for (const [key, value] of Object.entries(extra)) env[key] = value;
  return env;
}

function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => {
      server.close(() => resolve(true));
    });
  });
}

function portOpen(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: "127.0.0.1" });
    const finish = (open: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(400, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

async function choosePort(preferred: number, reserved: number[]): Promise<number> {
  if (!reserved.includes(preferred) && (await portFree(preferred))) return preferred;
  for (let port = 3410; port < 3600; port += 1) {
    if (reserved.includes(port)) continue;
    if (await portFree(port)) return port;
  }
  throw new Error("No free loopback port was available.");
}

function startLogged(
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  logPath: string,
): ChildProcess {
  const out = createWriteStream(logPath, { flags: "w" });
  const child = spawn(process.execPath, [nextBin, ...args], {
    cwd,
    env,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.pipe(out);
  child.stderr?.pipe(out);
  child.once("exit", () => {
    out.end();
  });
  children.push(child);
  return child;
}

function stopChildren(): void {
  for (const child of children) {
    if (!child.pid) continue;
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      try {
        child.kill("SIGTERM");
      } catch {
        // already exited
      }
    }
  }
}

async function waitExit(child: ChildProcess, logPath: string, label: string): Promise<void> {
  const code = await new Promise<number>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (status) => resolve(status ?? 1));
  });
  if (code !== 0) {
    const tail = redact(await readFile(logPath, "utf8").catch(() => "")).slice(-4000);
    throw new Error(`${label} exited ${code}\n${tail}`);
  }
}

async function waitReady(child: ChildProcess, logPath: string, port: number, label: string): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < 120_000) {
    if (child.exitCode !== null) {
      const tail = redact(await readFile(logPath, "utf8").catch(() => "")).slice(-4000);
      throw new Error(`${label} exited before ready\n${tail}`);
    }
    const text = await readFile(logPath, "utf8").catch(() => "");
    if (text.includes("Ready") && (await portOpen(port))) return;
    await delay(400);
  }
  const tail = redact(await readFile(logPath, "utf8").catch(() => "")).slice(-2000);
  throw new Error(`${label} was not ready\n${tail}`);
}

async function fetchManual(
  url: string,
  init: RequestInit = {},
): Promise<{ response: Response; bytes: Buffer; text: string }> {
  const response = await fetch(url, { ...init, redirect: "manual" });
  const bytes = Buffer.from(await response.arrayBuffer());
  const text = bytes.toString("utf8");
  return { response, bytes, text };
}

function locationOf(response: Response): string {
  return response.headers.get("location") ?? "";
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function imageSize(bytes: Buffer): { format: string; width: number; height: number } | null {
  if (bytes.length >= 24 && bytes[0] === 0x89 && bytes.toString("ascii", 1, 4) === "PNG") {
    return { format: "png", width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") {
    const chunk = bytes.toString("ascii", 12, 16);
    if (chunk === "VP8X" && bytes.length >= 30) {
      return {
        format: "webp",
        width: 1 + bytes.readUIntLE(24, 3),
        height: 1 + bytes.readUIntLE(27, 3),
      };
    }
    if (chunk === "VP8 " && bytes.length >= 30) {
      return {
        format: "webp",
        width: bytes.readUInt16LE(26) & 0x3fff,
        height: bytes.readUInt16LE(28) & 0x3fff,
      };
    }
    if (chunk === "VP8L" && bytes.length >= 25) {
      const bits = bytes.readUInt32LE(21);
      return {
        format: "webp",
        width: (bits & 0x3fff) + 1,
        height: ((bits >> 14) & 0x3fff) + 1,
      };
    }
  }
  return null;
}

function staticPaths(html: string): string[] {
  const found = new Set<string>();
  for (const match of html.matchAll(/\/(?:shop-static\/)?_next\/static\/[^"'\\\s)]+/g)) {
    const value = match[0];
    if (!value) continue;
    found.add(value.split("#")[0] ?? value);
  }
  return [...found];
}

async function walkFiles(dir: string): Promise<string[]> {
  const files: string[] = [];
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walkFiles(full)));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

function manifestActionIds(value: unknown, name: string, parentKey = ""): string[] {
  if (!isRecord(value)) return [];
  const found: string[] = [];
  if (value.exportedName === name && /^[0-9a-f]{40,}$/.test(parentKey)) found.push(parentKey);
  for (const [key, child] of Object.entries(value)) {
    if (key === "encryptionKey") continue;
    found.push(...manifestActionIds(child, name, key));
  }
  return found;
}

async function actionIds(): Promise<{ add: string; update: string; manifestIds: number }> {
  const manifests = (await walkFiles(path.join(shopDir, ".next"))).filter((file) =>
    file.endsWith("server-reference-manifest.json"),
  );
  const addIds = new Set<string>();
  const updateIds = new Set<string>();
  for (const file of manifests) {
    const parsed: unknown = JSON.parse(await readFile(file, "utf8"));
    for (const id of manifestActionIds(parsed, "addToCartAction")) addIds.add(id);
    for (const id of manifestActionIds(parsed, "updateCartItemQuantityAction")) updateIds.add(id);
  }
  if (addIds.size !== 1 || updateIds.size !== 1) {
    throw new Error(
      `Could not bind cart action ids from the server reference manifest (add ${addIds.size}, update ${updateIds.size}).`,
    );
  }
  const add = [...addIds][0] ?? "";
  const update = [...updateIds][0] ?? "";
  return { add, update, manifestIds: addIds.size + updateIds.size };
}

function loadEncodeReply(): (input: unknown) => Promise<unknown> {
  const loaded: unknown = createRequire(import.meta.url)(
    "next/dist/compiled/react-server-dom-webpack/cjs/react-server-dom-webpack-client.node.production.js",
  );
  if (!isRecord(loaded) || !isEncodeReply(loaded.encodeReply)) {
    throw new Error("encodeReply export is missing.");
  }
  return loaded.encodeReply;
}

function cookieHeaders(response: Response): string[] {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof headers.getSetCookie === "function") return headers.getSetCookie();
  const single = response.headers.get("set-cookie");
  return single ? [single] : [];
}

function actionSummary(response: Response, text: string): string {
  const type = response.headers.get("content-type") ?? "";
  const names = cookieHeaders(response).map((header) => header.split("=", 1)[0] ?? "");
  const markers = [
    "M4 local synthetic",
    "itemCount",
    "Invalid Server Actions",
    "Server action not found",
    "Your cart is empty",
  ].filter((marker) => text.includes(marker));
  const snippet = redact(text).replace(/\s+/g, " ").slice(0, 180);
  return `type ${type} cookies ${names.join(",") || "none"} markers ${markers.join(",") || "none"} body ${snippet}`;
}

function cartCookie(headers: string[]): { raw: string; value: string; attributes: string[] } | null {
  const header = headers.find((item) => item.toLowerCase().startsWith("ths-cart="));
  if (!header) return null;
  const parts = header.split(";").map((part) => part.trim());
  const first = parts[0] ?? "";
  const eq = first.indexOf("=");
  return {
    raw: header,
    value: eq >= 0 ? first.slice(eq + 1) : "",
    attributes: parts.slice(1).map((part) => part.split("=")[0]?.toLowerCase() ?? ""),
  };
}

function cartState(rawValue: string): { quantity: number; title: string } | null {
  try {
    const parsed: unknown = JSON.parse(decodeURIComponent(rawValue));
    if (!isRecord(parsed) || !Array.isArray(parsed.items)) return null;
    const item = parsed.items.find(
      (entry) => isRecord(entry) && entry.key === CART_KEY,
    );
    if (!isRecord(item) || typeof item.quantity !== "number") return null;
    return {
      quantity: item.quantity,
      title: typeof item.title === "string" ? item.title : "",
    };
  } catch {
    return null;
  }
}

async function postActionTo(
  url: string,
  actionId: string,
  args: unknown[],
  origin: string,
  cookie: string,
): Promise<{ response: Response; bytes: Buffer; text: string }> {
  const encodeReply = loadEncodeReply();
  const body = await encodeReply(args);
  if (typeof body !== "string" && !(body instanceof FormData)) {
    throw new Error("encodeReply did not return a string or FormData.");
  }
  const headers = new Headers();
  headers.set("accept", "text/x-component");
  headers.set("next-action", actionId);
  headers.set("origin", origin);
  if (cookie) headers.set("cookie", `ths-cart=${cookie}`);
  if (typeof body === "string") headers.set("content-type", "text/plain;charset=UTF-8");
  return fetchManual(url, { method: "POST", headers, body });
}

function postAction(
  actionId: string,
  args: unknown[],
  origin: string,
  cookie: string,
): Promise<{ response: Response; bytes: Buffer; text: string }> {
  return postActionTo(`${publicOrigin}/cart`, actionId, args, origin, cookie);
}

async function publicFiles(dir: string): Promise<Map<string, string>> {
  const root = path.join(dir, "public");
  const files = await walkFiles(root);
  const hashes = new Map<string, string>();
  for (const file of files) {
    const rel = `/${path.relative(root, file).split(path.sep).join("/")}`;
    hashes.set(rel, sha256(await readFile(file)));
  }
  return hashes;
}

function containsUpstream(value: string): boolean {
  return value.includes(upstreamOrigin) || value.includes(`127.0.0.1:`) && value.includes(String(new URL(upstreamOrigin).port));
}

async function main(): Promise<void> {
  await mkdir(privateDir, { recursive: true });
  await mkdir(evidenceDir, { recursive: true });
  const publicPort = await choosePort(3002, []);
  const upstreamPort = await choosePort(3000, [publicPort]);
  publicOrigin = `http://127.0.0.1:${publicPort}`;
  upstreamOrigin = `http://127.0.0.1:${upstreamPort}`;
  console.log(`public ${publicOrigin} upstream ${upstreamOrigin}`);

  const shared = childEnv({
    NEXT_PUBLIC_SITE_URL: publicOrigin,
    NEXT_PUBLIC_MARKETING_URL: publicOrigin,
    NEXT_PUBLIC_SHOP_URL: publicOrigin,
    SHOP_UPSTREAM_ORIGIN: upstreamOrigin,
  });

  const marketingBuildLog = path.join(privateDir, "marketing-build.log");
  const shopBuildLog = path.join(privateDir, "shop-build.log");
  const marketing = startLogged(["build"], marketingDir, shared, marketingBuildLog);
  const shop = startLogged(["build"], shopDir, shared, shopBuildLog);
  await Promise.all([
    waitExit(marketing, marketingBuildLog, "marketing build"),
    waitExit(shop, shopBuildLog, "shop build"),
  ]);
  record("production builds", true, "marketing and shop next build exited 0");

  await writeFile(
    hookPath,
    [
      "const fs = require('node:fs');",
      "const http = require('node:http');",
      "const https = require('node:https');",
      "const dest = process.env.M4_REQUEST_LOG;",
      "function wrap(mod) {",
      "  const original = mod.Server.prototype.emit;",
      "  mod.Server.prototype.emit = function (event, req, ...rest) {",
      "    if (event === 'request' && req && dest && typeof req.method === 'string' && typeof req.url === 'string') {",
      "      var length = req.headers && (req.headers['content-length'] || '-');",
      "      var action = req.headers && typeof req.headers['next-action'] === 'string' ? 'action' : 'no-action';",
      "      var rawCookie = req.headers && typeof req.headers.cookie === 'string' ? req.headers.cookie : '';",
      "      var marker = 'ths-cart=';",
      "      var cookieAt = rawCookie.indexOf(marker);",
      "      var cookieNote = 'no-cart-cookie bytes ' + rawCookie.length;",
      "      if (cookieAt >= 0) {",
      "        var cookieValue = rawCookie.slice(cookieAt + marker.length).split(';')[0];",
      "        var itemNote = 'parse-fail';",
      "        try {",
      "          var parsed = JSON.parse(decodeURIComponent(cookieValue));",
      "          itemNote = parsed && Array.isArray(parsed.items) ? 'items ' + parsed.items.length : 'no-items';",
      "        } catch (error) {",
      "          itemNote = 'parse-fail';",
      "        }",
      "        cookieNote = 'cart-cookie bytes ' + rawCookie.length + ' value-bytes ' + cookieValue.length + ' ' + itemNote;",
      "      }",
      "      fs.appendFileSync(dest, req.method + ' ' + req.url + ' ' + action + ' ' + cookieNote + ' ' + length + '\\n');",
      "    }",
      "    return original.call(this, event, req, ...rest);",
      "  };",
      "}",
      "wrap(http);",
      "wrap(https);",
      "",
    ].join("\n"),
  );
  await writeFile(shopRequestLog, "");

  const marketingStartLog = path.join(privateDir, "marketing-start.log");
  const shopStartLog = path.join(privateDir, "shop-start.log");
  const shopServer = startLogged(
    ["start", "--hostname", "127.0.0.1", "--port", String(upstreamPort)],
    shopDir,
    { ...shared, NODE_OPTIONS: `--require ${hookPath}`, M4_REQUEST_LOG: shopRequestLog },
    shopStartLog,
  );
  const marketingServer = startLogged(
    ["start", "--hostname", "127.0.0.1", "--port", String(publicPort)],
    marketingDir,
    shared,
    marketingStartLog,
  );
  await Promise.all([
    waitReady(shopServer, shopStartLog, upstreamPort, "shop"),
    waitReady(marketingServer, marketingStartLog, publicPort, "marketing"),
  ]);

  const home = await fetchManual(`${publicOrigin}/`);
  const homeMarketing404 =
    home.response.status === 404 &&
    home.text.includes("We can't find that page") &&
    !home.text.includes("This page is not in the catalog") &&
    !home.text.includes("Medical product catalog");
  record(
    "marketing root 404",
    homeMarketing404,
    `status ${home.response.status}`,
  );

  const contact = await fetchManual(`${publicOrigin}/contact`);
  record(
    "contact stays marketing",
    contact.response.status === 200 &&
      contact.text.includes("Request pricing") &&
      contact.text.includes("Customer care"),
    `status ${contact.response.status}`,
  );
  const quote = await fetchManual(`${publicOrigin}/request-a-quote`);
  record(
    "quote stays marketing",
    quote.response.status === 200 && quote.text.includes("It is not an order"),
    `status ${quote.response.status}`,
  );
  const ordering = await fetchManual(`${publicOrigin}/how-ordering-works`);
  record(
    "ordering stays marketing",
    ordering.response.status === 200 &&
      ordering.text.includes("Payment clears before we purchase"),
    `status ${ordering.response.status}`,
  );

  const products = await fetchManual(`${publicOrigin}/products`);
  record(
    "products reach shop",
    products.response.status === 200 && products.text.includes("Medical product catalog"),
    `status ${products.response.status}`,
  );
  const search = await fetchManual(`${publicOrigin}/search?q=a&page=2`);
  record(
    "search page reaches shop",
    search.response.status === 200 && search.text.includes("Catalog search"),
    `status ${search.response.status}`,
  );
  const emptyCart = await fetchManual(`${publicOrigin}/cart`);
  record(
    "cart reaches shop",
    emptyCart.response.status === 200 && emptyCart.text.includes("Your cart"),
    `status ${emptyCart.response.status}`,
  );

  const shopRedirect = await fetchManual(`${publicOrigin}/shop?x=1`);
  const redirectLocation = locationOf(shopRedirect.response);
  record(
    "shop redirect public location",
    (shopRedirect.response.status === 308 || shopRedirect.response.status === 307) &&
      (redirectLocation === "/products?x=1" ||
        redirectLocation === `${publicOrigin}/products?x=1`) &&
      !redirectLocation.includes(upstreamOrigin),
    `status ${shopRedirect.response.status} location ${redirectLocation}`,
  );
  const shopSlash = await fetchManual(`${publicOrigin}/shop/?x=1`);
  let slashLocation = locationOf(shopSlash.response);
  let slashChain = slashLocation;
  if (
    (shopSlash.response.status === 308 || shopSlash.response.status === 307) &&
    (slashLocation === "/shop?x=1" || slashLocation === `${publicOrigin}/shop?x=1`)
  ) {
    const nextHop = slashLocation.startsWith("http")
      ? slashLocation
      : `${publicOrigin}${slashLocation}`;
    const followed = await fetchManual(nextHop);
    slashLocation = locationOf(followed.response);
    slashChain = `/shop?x=1 -> ${slashLocation}`;
  }
  record(
    "shop slash redirect",
    !slashChain.includes(upstreamOrigin) &&
      !slashLocation.includes(upstreamOrigin) &&
      (slashLocation === "/products?x=1" || slashLocation === `${publicOrigin}/products?x=1`),
    `status ${shopSlash.response.status} ${slashChain}`,
  );

  const marketingChunk = staticPaths(home.text).find((item) => item.startsWith("/_next/static/") && item.endsWith(".js"));
  const shopChunk = staticPaths(products.text).find(
    (item) => item.startsWith("/shop-static/_next/static/") && item.endsWith(".js"),
  );
  if (!marketingChunk || !shopChunk) {
    record("chunk urls", false, `marketing ${marketingChunk ?? "missing"} shop ${shopChunk ?? "missing"}`);
  } else {
    const marketingBytes = await fetchManual(`${publicOrigin}${marketingChunk}`);
    const marketingViaShopPrefix = await fetchManual(`${publicOrigin}/shop-static${marketingChunk}`);
    const shopBytes = await fetchManual(`${publicOrigin}${shopChunk}`);
    const shopUnprefixed = shopChunk.replace(/^\/shop-static/, "");
    const shopViaMarketing = await fetchManual(`${publicOrigin}${shopUnprefixed}`);
    record(
      "distinct chunks",
      marketingBytes.response.status === 200 &&
        marketingBytes.text.includes("function") &&
        marketingViaShopPrefix.response.status !== 200 &&
        shopBytes.response.status === 200 &&
        shopBytes.bytes.length > 0 &&
        sha256(marketingBytes.bytes) !== sha256(shopBytes.bytes) &&
        (shopViaMarketing.response.status !== 200 ||
          sha256(shopViaMarketing.bytes) !== sha256(shopBytes.bytes)),
      `marketing ${marketingBytes.response.status} prefixed ${marketingViaShopPrefix.response.status} shop ${shopBytes.response.status} unprefixed ${shopViaMarketing.response.status}`,
    );
  }

  const marketingFont = staticPaths(`${home.text}\n${(await fetchManual(`${publicOrigin}${staticPaths(home.text).find((item) => item.endsWith(".css")) ?? "/missing"}`)).text}`).find((item) =>
    item.includes("/_next/static/media/"),
  );
  const shopCss = staticPaths(products.text).find((item) => item.endsWith(".css"));
  const shopCssBody = shopCss ? await fetchManual(`${publicOrigin}${shopCss}`) : null;
  const shopFont = staticPaths(`${products.text}\n${shopCssBody?.text ?? ""}`).find((item) =>
    item.includes("/shop-static/_next/static/media/"),
  );
  if (marketingFont && shopFont) {
    const marketingFontRes = await fetchManual(`${publicOrigin}${marketingFont}`);
    const shopFontRes = await fetchManual(`${publicOrigin}${shopFont}`);
    const fontMagic = (bytes: Buffer) =>
      bytes.toString("ascii", 0, 4) === "wOFF" ||
      bytes.toString("ascii", 0, 4) === "wOF2" ||
      bytes.toString("ascii", 0, 4) === "OTTO" ||
      bytes.toString("ascii", 0, 4) === "RIFF";
    record(
      "font path ownership",
      marketingFontRes.response.status === 200 &&
        shopFontRes.response.status === 200 &&
        fontMagic(marketingFontRes.bytes) &&
        fontMagic(shopFontRes.bytes) &&
        marketingFont.startsWith("/_next/static/media/") &&
        shopFont.startsWith("/shop-static/_next/static/media/"),
      `marketing ${marketingFontRes.response.status} ${marketingFontRes.response.headers.get("content-type")} shop ${shopFontRes.response.status} ${shopFontRes.response.headers.get("content-type")}`,
    );
  } else {
    record("font path ownership", false, `marketing ${marketingFont ?? "missing"} shop ${shopFont ?? "missing"}`);
  }

  const imageQuery = "/shop-static/_next/image?url=%2Ffavicon-32x32.png&w=32&q=75";
  const imageHeaders = { accept: "image/png" };
  const publicImage = await fetchManual(`${publicOrigin}${imageQuery}`, { headers: imageHeaders });
  const upstreamImage = await fetchManual(`${upstreamOrigin}${imageQuery}`, { headers: imageHeaders });
  const publicSize = imageSize(publicImage.bytes);
  const upstreamSize = imageSize(upstreamImage.bytes);
  record(
    "shop optimizer bytes",
    publicImage.response.status === 200 &&
      upstreamImage.response.status === 200 &&
      publicSize !== null &&
      upstreamSize !== null &&
      publicSize.width === 32 &&
      publicSize.height === 32 &&
      publicSize.format === upstreamSize.format &&
      sha256(publicImage.bytes) === sha256(upstreamImage.bytes) &&
      (publicImage.response.headers.get("content-type") ?? "").startsWith("image/"),
    `status ${publicImage.response.status} type ${publicImage.response.headers.get("content-type")} ${publicSize?.format ?? "unknown"} ${publicSize?.width ?? 0}x${publicSize?.height ?? 0} match ${sha256(publicImage.bytes) === sha256(upstreamImage.bytes)}`,
  );

  const intake = await fetchManual(`${publicOrigin}/api/intake`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: publicOrigin },
    body: "{}",
  });
  record(
    "intake stays marketing",
    intake.response.status === 503 && intake.text.includes('"outcome":"unavailable"'),
    `status ${intake.response.status}`,
  );
  const revalidate = await fetchManual(`${publicOrigin}/api/revalidate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  record(
    "revalidate stays marketing",
    revalidate.response.status === 503 && revalidate.text.includes("missing-secret"),
    `status ${revalidate.response.status}`,
  );
  const draft = await fetchManual(`${publicOrigin}/api/draft-mode/enable`);
  record(
    "draft preview stays marketing",
    draft.response.status === 503 && draft.text.includes("Draft preview is not configured."),
    `status ${draft.response.status}`,
  );
  const unknownApi = await fetchManual(`${publicOrigin}/api/not-a-shop-route`);
  record(
    "unknown api stays marketing",
    unknownApi.response.status === 404 && unknownApi.text.includes("We can't find that page"),
    `status ${unknownApi.response.status}`,
  );

  const searchApi = await fetchManual(`${publicOrigin}/api/search?q=a`);
  record(
    "shop search api",
    searchApi.response.status === 200 && searchApi.text.includes('"query":"a"') && searchApi.text.includes('"results":[]'),
    `status ${searchApi.response.status}`,
  );
  const contactApi = await fetchManual(`${publicOrigin}/api/contact`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  record(
    "shop contact rejection",
    contactApi.response.status === 400 && contactApi.text.includes("Name, email, and message are required."),
    `status ${contactApi.response.status}`,
  );
  const payment = await fetchManual(`${publicOrigin}/api/checkout/square/payment`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: publicOrigin },
    body: "{}",
  });
  record(
    "payment rejection",
    payment.response.status === 401 || payment.response.status === 500,
    `status ${payment.response.status} clerk gate remains open`,
  );
  const webhook = await fetchManual(`${publicOrigin}/api/shipstation/webhook`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  record(
    "shipstation rejection",
    webhook.response.status === 503 && webhook.text.includes("ShipStation webhook is not configured."),
    `status ${webhook.response.status}`,
  );
  const account = await fetchManual(`${publicOrigin}/account`);
  record(
    "account reaches shop boundary",
    account.response.status !== 404 || !account.text.includes("We can't find that page"),
    `status ${account.response.status}`,
  );

  const ids = await actionIds();
  const staticJs = (await walkFiles(path.join(shopDir, ".next/static"))).filter((file) => file.endsWith(".js"));
  let addChunkPath = "";
  for (const file of staticJs) {
    const text = await readFile(file, "utf8").catch(() => "");
    if (text.includes(ids.add)) {
      addChunkPath = `/shop-static/_next/${path.relative(path.join(shopDir, ".next"), file).split(path.sep).join("/")}`;
      break;
    }
  }
  const fetchedAddChunk = addChunkPath
    ? await fetchManual(`${publicOrigin}${addChunkPath}`)
    : null;
  record(
    "add action emitted in shop chunk",
    Boolean(fetchedAddChunk && fetchedAddChunk.response.status === 200 && fetchedAddChunk.text.includes(ids.add)),
    addChunkPath || "chunk missing",
  );

  // Post to the product route that owns this action. Posting to /cart makes
  // Next forward the action to another worker, and that internal fetch drops
  // Set-Cookie. The product route is shop-owned and handles the action itself.
  const added = await postActionTo(
    `${publicOrigin}/products/${PRODUCT_ID}`,
    ids.add,
    [
      {
        productId: PRODUCT_ID,
        slug: PRODUCT_ID,
        title: PRODUCT_TITLE,
        sku: "M4-LOCAL-1",
        quantity: 1,
      },
    ],
    publicOrigin,
    "",
  );
  const addedCookie = cartCookie(cookieHeaders(added.response));
  const addedState = addedCookie ? cartState(addedCookie.value) : null;
  const domainSet = addedCookie?.attributes.includes("domain") ?? false;
  record(
    "add action host-only cookie",
    added.response.status < 400 &&
      addedCookie !== null &&
      !domainSet &&
      addedCookie.attributes.includes("httponly") &&
      addedCookie.attributes.includes("path") &&
      addedCookie.attributes.includes("samesite") &&
      addedState?.quantity === 1 &&
      addedState.title === PRODUCT_TITLE,
    `status ${added.response.status} attributes ${(addedCookie?.attributes ?? []).join(",")} ${actionSummary(added.response, added.text)}`,
  );

  const cookieValue = addedCookie?.value ?? "";
  const marketingWithCart = await fetchManual(`${publicOrigin}/how-ordering-works`, {
    headers: cookieValue ? { cookie: `ths-cart=${cookieValue}` } : {},
  });
  const marketingSet = cartCookie(cookieHeaders(marketingWithCart.response));
  record(
    "marketing get preserves cart cookie",
    marketingWithCart.response.status === 200 &&
      marketingWithCart.text.includes("Payment clears before we purchase") &&
      (marketingSet === null || marketingSet.value === cookieValue),
    `status ${marketingWithCart.response.status}`,
  );

  const renderedCart = await fetchManual(`${publicOrigin}/cart`, {
    headers: { cookie: `ths-cart=${cookieValue}` },
  });
  const renderedScripts = staticPaths(renderedCart.text).filter((item) => item.endsWith(".js"));
  let renderedUpdate = false;
  for (const script of renderedScripts) {
    const scriptBody = await fetchManual(`${publicOrigin}${script}`);
    if (scriptBody.text.includes(ids.update)) {
      renderedUpdate = true;
      break;
    }
  }
  record(
    "rendered cart emits update action",
    renderedCart.response.status === 200 &&
      renderedCart.text.includes(PRODUCT_TITLE) &&
      renderedCart.text.includes("1 item ready to order.") &&
      renderedUpdate,
    `status ${renderedCart.response.status} scripts ${renderedScripts.length}`,
  );

  const updated = await postAction(ids.update, [CART_KEY, 4], publicOrigin, cookieValue);
  const updatedCookie = cartCookie(cookieHeaders(updated.response));
  const nextCookie = updatedCookie?.value || cookieValue;
  const updatedState = cartState(nextCookie);
  const cartAfter = await fetchManual(`${publicOrigin}/cart`, {
    headers: { cookie: `ths-cart=${nextCookie}` },
  });
  const quantityMarkup = cartAfter.text.includes('value="4"');
  const sentShape = cookieValue.startsWith("%7B") || cookieValue.startsWith("{") ? "json" : "other";
  const shopLogSoFar = await readFile(shopRequestLog, "utf8").catch(() => "");
  const cartLines = shopLogSoFar
    .split("\n")
    .filter((line) => line.startsWith("POST /cart") || line.startsWith("GET /cart"))
    .join(" | ");
  record(
    "quantity update",
    updated.response.status < 400 &&
      !updatedCookie?.attributes.includes("domain") &&
      updatedState?.quantity === 4 &&
      cartAfter.response.status === 200 &&
      cartAfter.text.includes("4 items ready to order.") &&
      cartAfter.text.includes(PRODUCT_TITLE) &&
      quantityMarkup,
    `status ${updated.response.status} cookie ${updatedState?.quantity ?? "none"} sent ${sentShape} length ${cookieValue.length} rendered ${cartAfter.response.status} four ${cartAfter.text.includes("4 items ready to order.")} value ${quantityMarkup} shop ${cartLines} ${actionSummary(updated.response, updated.text)}`,
  );

  const beforeForeignLog = (await readFile(shopStartLog, "utf8")).length;
  const foreign = await postAction(ids.update, [CART_KEY, 9], "https://invalid.test", nextCookie);
  const foreignCookie = cartCookie(cookieHeaders(foreign.response));
  const afterForeign = await fetchManual(`${publicOrigin}/cart`, {
    headers: { cookie: `ths-cart=${nextCookie}` },
  });
  const foreignMutated = foreignCookie ? cartState(foreignCookie.value)?.quantity === 9 : false;
  const foreignLog = (await readFile(shopStartLog, "utf8")).slice(beforeForeignLog);
  const csrfRejected =
    foreign.response.status >= 400 &&
    foreignLog.includes("Invalid Server Actions request") &&
    foreignLog.includes("invalid.test");
  record(
    "foreign origin rejected",
    csrfRejected &&
      foreignCookie === null &&
      !foreignMutated &&
      afterForeign.text.includes("4 items ready to order.") &&
      !afterForeign.text.includes("9 items ready to order."),
    `status ${foreign.response.status} CSRF diagnostic ${csrfRejected} no replacement cart cookie ${foreignCookie === null}`,
  );

  const shopLog = await readFile(shopRequestLog, "utf8").catch(() => "");
  const shopLines = shopLog.split("\n").filter(Boolean);
  const requestTarget = (line: string) => line.split(" ")[1] ?? "";
  const sawPath = (method: string, pathPrefix: string) =>
    shopLines.some((line) => line.startsWith(`${method} `) && requestTarget(line).startsWith(pathPrefix));
  record(
    "shop saw search query",
    shopLines.some(
      (line) =>
        requestTarget(line).startsWith("/search?") &&
        requestTarget(line).includes("q=a") &&
        requestTarget(line).includes("page=2"),
    ),
    "shop request log",
  );
  record(
    "no marketing fallback on shop",
    !shopLines.some((line) => requestTarget(line) === "/" || requestTarget(line).startsWith("/?")) &&
      !sawPath("GET", "/contact") &&
      !sawPath("GET", "/request-a-quote") &&
      !sawPath("GET", "/how-ordering-works") &&
      !sawPath("POST", "/api/intake") &&
      !sawPath("GET", "/api/draft-mode/enable"),
    `shop lines ${shopLines.length}`,
  );
  record(
    "shop saw optimizer and cart post",
    shopLines.some((line) => requestTarget(line).startsWith("/shop-static/_next/image?")) &&
      shopLines.some((line) => line.startsWith("POST /cart") && line.includes(" action ")),
    "shop request log",
  );

  const marketingPublic = await publicFiles(marketingDir);
  const shopPublic = await publicFiles(shopDir);
  const collisions: Array<Record<string, string | number>> = [];
  const overlap = [...marketingPublic.keys()].filter((file) => shopPublic.has(file)).sort();
  const httpPaths = [
    "/robots.txt",
    "/sitemap.xml",
    "/site.webmanifest",
    "/favicon.ico",
    "/favicon-32x32.png",
    "/apple-touch-icon.png",
    "/icon.png",
    "/opengraph-image",
    "/ths-logo.svg",
    "/images/practices/medspa-solutions.jpg",
  ];
  for (const file of overlap) {
    collisions.push({
      path: file,
      kind: "public-file",
      sameBytes: marketingPublic.get(file) === shopPublic.get(file) ? "yes" : "no",
      marketingSha256: marketingPublic.get(file) ?? "",
      shopSha256: shopPublic.get(file) ?? "",
    });
  }
  for (const route of httpPaths) {
    const left = await fetchManual(`${publicOrigin}${route}`);
    const right = await fetchManual(`${upstreamOrigin}${route}`);
    collisions.push({
      path: route,
      kind: "http",
      publicStatus: left.response.status,
      upstreamStatus: right.response.status,
      publicType: left.response.headers.get("content-type") ?? "",
      upstreamType: right.response.headers.get("content-type") ?? "",
      sameBytes: sha256(left.bytes) === sha256(right.bytes) ? "yes" : "no",
      publicSha256: sha256(left.bytes),
      upstreamSha256: sha256(right.bytes),
    });
  }
  record("collision inventory", true, `${overlap.length} overlapping public files`);

  const upstreamLeak = checks.some((check) => containsUpstream(check.detail) && check.name.includes("redirect"));
  if (upstreamLeak) record("upstream host leak", false, "a redirect detail contained the upstream origin");

  const evidence = {
    unit: "M4",
    scope: "local native routing foundation",
    passed: checks.every((check) => check.ok),
    publicOrigin,
    upstreamOrigin,
    topology: "composite",
    backend: "none — no Convex deployment was selected",
    sanity: {
      mode: "published-read-only",
      projectId: SANITY_PROJECT,
      dataset: SANITY_DATASET,
      anonymousHomepage404: home.response.status === 404,
    },
    clerk: "structurally valid publishable key in the probe process only; secret scrubbed; signed-in gate open",
    scrubbedEnv: [...scrubbedKeys],
    optimizer: checks.find((check) => check.name === "shop optimizer bytes") ?? null,
    remoteImages: "not requested — remote optimizer coverage is unavailable in this unit",
    cookieAttributeNames: addedCookie?.attributes ?? [],
    cookieDomain: domainSet,
    actionIds: { add: ids.add, update: ids.update, manifestIds: ids.manifestIds },
    collisions,
    checks,
    openGates: [
      "browser interaction",
      "rendered product-to-cart journey with an existing catalog product; this probe posts a client-exported action with synthetic arguments",
      "signed-in Clerk and WMS",
      "performance",
      "hosted cache and rollback",
      "composite robots and sitemap — marketing robots.ts was not switched",
      "public file moves and root metadata ownership",
      "draft business pages still 404 and block cutover",
      "remote image optimizer",
      "shop metadataBase falls back to http://localhost:3000 for social images — SEO follow-up, not a redirect leak",
    ],
    notClaimed: "M4 migration is not complete and no public cutover was performed.",
  };
  await writeFile(path.join(evidenceDir, "loopback.json"), `${JSON.stringify(evidence, null, 2)}\n`);
  await writeFile(path.join(evidenceDir, "loopback.md"), renderMarkdown(evidence, shopLines.length));
  if (!evidence.passed) {
    throw new Error("M4 loopback proof failed. Evidence retained.");
  }
}

function renderMarkdown(
  evidence: {
    passed: boolean;
    publicOrigin: string;
    upstreamOrigin: string;
    checks: Check[];
    collisions: Array<Record<string, string | number>>;
    openGates: string[];
    actionIds: { add: string; update: string; manifestIds: number };
  },
  shopLines: number,
): string {
  const rows = evidence.checks
    .map((check) => `| ${check.name} | ${check.ok ? "pass" : "fail"} | ${check.detail.replaceAll("|", "/")} |`)
    .join("\n");
  const collisionRows = evidence.collisions
    .map((item) => `| ${item.path} | ${item.kind} | ${item.sameBytes} | ${item.publicStatus ?? ""} | ${item.upstreamStatus ?? ""} |`)
    .join("\n");
  return `# M4 local routing loopback

This is a loopback proof of the native composite router. It is not a public cutover.

Public origin \`${evidence.publicOrigin}\`. Shop upstream \`${evidence.upstreamOrigin}\`. No Convex deployment was selected. Sanity was read anonymously from published \`${SANITY_PROJECT}/${SANITY_DATASET}\` only. Inherited deployment, mail, payment, and shipping variables were set empty before Next loaded local env files. The cart cookie value is not recorded.

Shop request log lines: ${shopLines}. Action ids come from server-reference-manifest exported names: add \`${evidence.actionIds.add}\`, update \`${evidence.actionIds.update}\`.

The add action is verified in a publicly served client chunk, then called with synthetic product arguments. No catalog backend is configured, and the probe does not render a valid product detail page or exercise its add button. This proves HTTP action forwarding and cookie behavior, not the complete rendered product-to-cart journey. The cart page and its update-action chunk are rendered and checked. Foreign-origin rejection requires a request-specific CSRF diagnostic and no replacement cart cookie.

| Check | Result | Detail |
| --- | --- | --- |
${rows}

## Collisions for the next unit

Public origin serves the marketing copy of overlapping root files. Nothing was moved.

| Path | Kind | Same bytes | Public status | Upstream status |
| --- | --- | --- | --- | --- |
${collisionRows}

## Open gates

${evidence.openGates.map((gate) => `- ${gate}`).join("\n")}

To return to standalone mode, unset \`THS_SITE_TOPOLOGY\` and \`NEXT_PUBLIC_THS_SITE_TOPOLOGY\`, rebuild both apps, and restart them with standalone origins. Changing runtime environment variables alone does not replace compiled asset URLs. Standalone configs omit the marketing rewrites, shop asset prefix, image path, and allowed action origins. This script does not rehearse that rollback. The pre-M4 shop deployment remains the public front door.

Result: ${evidence.passed ? "pass" : "fail"}.
`;
}

process.on("exit", () => {
  stopChildren();
});

main()
  .catch(async (error: unknown) => {
    stopChildren();
    const message = error instanceof Error ? error.stack ?? error.message : String(error);
    failureExcerpt = redact(message).slice(-5000);
    console.error(failureExcerpt);
    await mkdir(evidenceDir, { recursive: true }).catch(() => undefined);
    await writeFile(
      path.join(evidenceDir, "loopback.json"),
      `${JSON.stringify({ unit: "M4", passed: false, publicOrigin, upstreamOrigin, failure: failureExcerpt, checks }, null, 2)}\n`,
    );
    await writeFile(
      path.join(evidenceDir, "loopback.md"),
      `# M4 local routing loopback\n\nThe proof stopped before a complete pass.\n\n\`\`\`\n${failureExcerpt}\n\`\`\`\n`,
    );
    process.exitCode = 1;
  })
  .finally(() => {
    stopChildren();
  });
