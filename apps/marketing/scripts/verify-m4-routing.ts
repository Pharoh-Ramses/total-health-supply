import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import http from "node:http";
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
const PRODUCT_SKU = "M4-LOCAL-1";
const PRODUCT_DESCRIPTION =
  "Labeled synthetic catalog row for the M4 routing probe. Not warehouse inventory.";
const PRODUCT_PRICE = 9.5;
const PRODUCT_REGULAR_PRICE = 12.5;
const PRODUCT_WHOLESALE = 77.77;
const CATEGORY_SLUG = "m4-probe-gloves";
const CATEGORY_TITLE = "M4 probe gloves";
const BRAND_TITLE = "M4 Probe";
const CART_KEY = `${PRODUCT_ID}:one_time`;
const SANITY_PROJECT = "ls1p5cep";
const SANITY_DATASET = "development";
const READ_QUERIES = new Set([
  "storefronts:getListingBySlug",
  "storefronts:getListingsByIds",
  "storefronts:search",
  "storefronts:facets",
  "storefronts:stats",
  "storefronts:catalogPage",
  "storefronts:sitemapPage",
  "storefronts:featured",
  "promotions:listForStorefront",
  "categories:getBySlug",
  "categories:listRoots",
]);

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
const catalogEvents: string[] = [];
let publicOrigin = "";
let upstreamOrigin = "";
let catalogOrigin = "";
let startingHead = "";
let failureExcerpt = "";
let catalogServer: http.Server | null = null;
let marketingServer: ChildProcess | null = null;
let shopServer: ChildProcess | null = null;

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

function childEnv(
  extra: Record<string, string>,
  topology: "composite" | "standalone" = "composite",
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { NODE_ENV: "production" };
  for (const key of keptEnv) {
    const value = process.env[key];
    if (value !== undefined) env[key] = value;
  }
  for (const key of scrubbedKeys) env[key] = "";
  env.NEXT_TELEMETRY_DISABLED = "1";
  env.THS_SITE_INDEXING = "public";
  if (topology === "composite") {
    env.THS_SITE_TOPOLOGY = "composite";
    env.NEXT_PUBLIC_THS_SITE_TOPOLOGY = "composite";
  }
  env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = `pk_test_${Buffer.from("clerk.local$", "utf8").toString("base64")}`;
  env.NEXT_PUBLIC_CLERK_SIGN_IN_URL = "/sign-in";
  env.NEXT_PUBLIC_CLERK_SIGN_UP_URL = "/sign-up";
  for (const [key, value] of Object.entries(extra)) env[key] = value;
  if (topology === "standalone") {
    delete env.THS_SITE_TOPOLOGY;
    delete env.NEXT_PUBLIC_THS_SITE_TOPOLOGY;
  }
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
  const preloadFlag = process.versions.bun ? "--preload" : "--require";
  const runtimeArgs = args[0] === "start" ? [preloadFlag, hookPath, nextBin, ...args] : [nextBin, ...args];
  const child = spawn(process.execPath, runtimeArgs, {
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

function stopProcess(child: ChildProcess | null): void {
  if (!child?.pid || child.exitCode !== null) return;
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

function stopChildren(): void {
  if (catalogServer) {
    catalogServer.close();
    catalogServer = null;
  }
  for (const child of children) stopProcess(child);
}

async function waitPortClosed(port: number): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < 15_000) {
    if (!(await portOpen(port))) return;
    await delay(200);
  }
  throw new Error(`Port ${port} stayed open after the server stopped.`);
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

function syntheticCatalogRow() {
  return {
    skuId: PRODUCT_ID,
    sku: PRODUCT_SKU,
    title: PRODUCT_TITLE,
    slug: PRODUCT_ID,
    description: PRODUCT_DESCRIPTION,
    brand: BRAND_TITLE,
    distributionClass: "otc" as const,
    imageUrl: null,
    wholesalePrice: PRODUCT_WHOLESALE,
    retailPrice: PRODUCT_REGULAR_PRICE,
    advertisedPrice: PRODUCT_PRICE,
    onHand: 41,
    reserved: 17,
    available: 3,
    inStock: true,
    categories: [{ slug: CATEGORY_SLUG, title: CATEGORY_TITLE }],
  };
}

function catalogQueryMatches(query: string): boolean {
  const normalized = query.trim().toLowerCase();
  if (normalized.length < 2) return false;
  const haystack = [PRODUCT_TITLE, PRODUCT_SKU, PRODUCT_ID].join(" ").toLowerCase();
  if (normalized.length < 3) {
    return haystack.split(/[^a-z0-9]+/).includes(normalized);
  }
  return haystack.includes(normalized);
}

function catalogValue(name: string, args: Record<string, unknown>): unknown {
  const slug = typeof args.slug === "string" ? args.slug : "";
  const storefront = typeof args.storefrontSlug === "string" ? args.storefrontSlug : "";
  const row = syntheticCatalogRow();
  const ths = storefront === "ths";
  switch (name) {
    case "storefronts:getListingBySlug":
      return ths && slug === PRODUCT_ID ? row : null;
    case "storefronts:getListingsByIds": {
      const ids = Array.isArray(args.skuIds) ? args.skuIds : [];
      return ths && ids.includes(PRODUCT_ID) ? [row] : [];
    }
    case "storefronts:search": {
      const query = typeof args.query === "string" ? args.query : "";
      return ths && catalogQueryMatches(query) ? [row] : [];
    }
    case "storefronts:facets":
      return ths
        ? {
            brands: [{ slug: "m4-probe", title: BRAND_TITLE, productCount: 1 }],
            categories: [{ slug: CATEGORY_SLUG, title: CATEGORY_TITLE, productCount: 1 }],
          }
        : { brands: [], categories: [] };
    case "storefronts:stats":
      return ths
        ? { listingCount: 1, inStockCount: 1, brandCount: 1 }
        : { listingCount: 0, inStockCount: 0, brandCount: 0 };
    case "storefronts:catalogPage": {
      const page = typeof args.page === "number" ? args.page : 1;
      const category = typeof args.categorySlug === "string" ? args.categorySlug : "";
      const brand = typeof args.brandSlug === "string" ? args.brandSlug : "";
      const include =
        ths &&
        page === 1 &&
        (category === "" || category === CATEGORY_SLUG) &&
        (brand === "" || brand === "m4-probe");
      return {
        products: include ? [row] : [],
        total: include ? 1 : 0,
        totalPages: 1,
        page,
        continueCursor: null,
        isDone: true,
      };
    }
    case "storefronts:sitemapPage": {
      const pageIndex = typeof args.pageIndex === "number" ? args.pageIndex : 0;
      return ths && pageIndex === 0 ? [{ slug: PRODUCT_ID }] : [];
    }
    case "storefronts:featured":
      return ths ? [row] : [];
    case "promotions:listForStorefront":
      return [];
    case "categories:getBySlug":
      return slug === CATEGORY_SLUG
        ? {
            slug: CATEGORY_SLUG,
            title: CATEGORY_TITLE,
            productCount: 1,
            description: null,
            children: [],
          }
        : null;
    case "categories:listRoots":
      return [{ slug: CATEGORY_SLUG, title: CATEGORY_TITLE, productCount: 1 }];
    default:
      return undefined;
  }
}

function noteCatalog(line: string): void {
  catalogEvents.push(line);
}

function catalogReceipt() {
  const rejectedWrites = catalogEvents.filter((line) => line.startsWith("REJECT write")).length;
  const rejectedQueries = catalogEvents.filter((line) => line.startsWith("REJECT query")).length;
  const allowed = catalogEvents.filter((line) => line.startsWith("ALLOW")).length;
  return {
    source: "probe-owned loopback HTTP fixture",
    protocol: "Convex HTTP POST /api/query with convex_encoded_json",
    persistence: "none",
    liveInventory: false,
    convexDeployment: "not selected",
    cloudProxy: false,
    origin: catalogOrigin,
    label:
      "Mocked catalog DTO derived from the storefront catalog row and public mappers. One labeled synthetic product. Not Convex persistence and not live warehouse inventory.",
    allowlist: [...READ_QUERIES],
    allowed,
    rejectedQueries,
    rejectedWrites,
  };
}

function readRequestBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer | string) => {
      chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store",
  });
  res.end(payload);
}

async function startCatalogFixture(port: number): Promise<void> {
  catalogOrigin = `http://127.0.0.1:${port}`;
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", catalogOrigin);
    const functionName = "";
    try {
      if (req.method !== "POST") {
        noteCatalog(`REJECT method ${req.method ?? "unknown"} ${url.pathname}`);
        sendJson(res, 405, { status: "error", errorMessage: "m4 catalog fixture allows POST only" });
        return;
      }
      const raw = await readRequestBody(req);
      const parsed: unknown = raw ? JSON.parse(raw) : {};
      const name = isRecord(parsed) && typeof parsed.path === "string" ? parsed.path : "";
      const write =
        url.pathname === "/api/mutation" ||
        url.pathname === "/api/action" ||
        name.includes("mutation") ||
        /(?:^|:)(?:upsert|insert|patch|replace|delete|remove)/i.test(name);
      if (write || url.pathname !== "/api/query") {
        noteCatalog(`REJECT write ${url.pathname} ${name || "-"}`);
        sendJson(res, 403, {
          status: "error",
          errorMessage: "m4 catalog fixture rejects mutations, actions, and writes",
        });
        return;
      }
      if (!READ_QUERIES.has(name)) {
        noteCatalog(`REJECT query ${name || url.pathname}`);
        sendJson(res, 200, {
          status: "error",
          errorMessage: "m4 catalog fixture rejected an unknown read",
        });
        return;
      }
      const args =
        isRecord(parsed) && Array.isArray(parsed.args) && isRecord(parsed.args[0]) ? parsed.args[0] : {};
      const value = catalogValue(name, args);
      if (value === undefined) {
        noteCatalog(`REJECT query ${name}`);
        sendJson(res, 200, {
          status: "error",
          errorMessage: "m4 catalog fixture rejected an unknown read",
        });
        return;
      }
      noteCatalog(`ALLOW ${name}`);
      sendJson(res, 200, { status: "success", value });
    } catch {
      noteCatalog(`REJECT write ${url.pathname} ${functionName || "unreadable"}`);
      sendJson(res, 400, { status: "error", errorMessage: "m4 catalog fixture rejected the request" });
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve());
  });
  catalogServer = server;
}

async function assertCatalogFixture(): Promise<void> {
  const query = async (name: string, args: Record<string, unknown>) => {
    const response = await fetch(`${catalogOrigin}/api/query`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: name, format: "convex_encoded_json", args: [args] }),
    });
    const body: unknown = await response.json();
    return { status: response.status, body };
  };
  const found = await query("storefronts:getListingBySlug", {
    storefrontSlug: "ths",
    slug: PRODUCT_ID,
    now: 1,
  });
  const foundValue = isRecord(found.body) ? found.body.value : undefined;
  if (
    found.status !== 200 ||
    !isRecord(found.body) ||
    found.body.status !== "success" ||
    !isRecord(foundValue) ||
    foundValue.sku !== PRODUCT_SKU ||
    foundValue.wholesalePrice !== PRODUCT_WHOLESALE
  ) {
    throw new Error("catalog fixture did not return the labeled synthetic row");
  }
  const missing = await query("storefronts:getListingBySlug", {
    storefrontSlug: "ths",
    slug: "not-the-synthetic-row",
    now: 1,
  });
  if (!isRecord(missing.body) || missing.body.value !== null) {
    throw new Error("catalog fixture returned a row for an unknown slug");
  }
  const mutation = await fetch(`${catalogOrigin}/api/mutation`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ path: "storefronts:upsertListing", args: [{}] }),
  });
  const action = await fetch(`${catalogOrigin}/api/action`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ path: "commerce:recordOrder", args: [{}] }),
  });
  const writeQuery = await query("storefronts:upsertListing", { storefrontSlug: "ths" });
  if (mutation.status !== 403 || action.status !== 403 || !isRecord(writeQuery.body) || writeQuery.body.status !== "error") {
    throw new Error("catalog fixture accepted a write");
  }
  const cloudMarked = catalogEvents.some((line) => line.includes("convex.cloud") || line.includes("cheerful-crow"));
  if (cloudMarked) throw new Error("catalog fixture referenced a cloud deployment");
}

async function renderedShopScripts(html: string): Promise<Map<string, string>> {
  const queue = staticPaths(html).filter(
    (item) => item.startsWith("/shop-static/_next/static/") && item.endsWith(".js"),
  );
  const bodies = new Map<string, string>();
  while (queue.length > 0 && bodies.size < 40) {
    const next = queue.shift();
    if (!next || bodies.has(next)) continue;
    const fetched = await fetchManual(`${publicOrigin}${next}`);
    if (fetched.response.status !== 200) continue;
    bodies.set(next, fetched.text);
    for (const match of fetched.text.matchAll(/\/shop-static\/_next\/static\/[^"'\\\s)]+\.js/g)) {
      const child = match[0];
      if (child && !bodies.has(child)) queue.push(child);
    }
  }
  return bodies;
}

function citesRootAsset(html: string, assetPath: string): boolean {
  const origin = publicOrigin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const asset = assetPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:href|content)=["'](?:${origin})?${asset}(?:["'?])`).test(html);
}

function xmlLocs(xml: string): string[] {
  return [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) =>
    (match[1] ?? "").replaceAll("&amp;", "&"),
  );
}

function isUrlSet(xml: string): boolean {
  return xml.includes("<urlset") && xml.includes("</urlset>") && !xml.includes("<sitemapindex");
}

function isSitemapIndex(xml: string): boolean {
  return (
    xml.includes("<sitemapindex") &&
    xml.includes("</sitemapindex>") &&
    !xml.includes("<urlset") &&
    !xml.includes("<url>")
  );
}

function metaNamed(html: string, name: string): string {
  const forward = html.match(new RegExp(`name="${name}"[^>]*content="([^"]*)"`, "i"));
  if (forward?.[1]) return forward[1];
  return html.match(new RegExp(`content="([^"]*)"[^>]*name="${name}"`, "i"))?.[1] ?? "";
}

function hasNoIndex(html: string): boolean {
  return /(?:^|,\s*)noindex(?:,|$)/i.test(metaNamed(html, "robots"));
}

function isIndexFollow(html: string): boolean {
  const content = metaNamed(html, "robots");
  return /(?:^|,\s*)index(?:,|$)/i.test(content) && !/noindex/i.test(content);
}

function privateDiscoveryLeak(value: string): string | null {
  const markers = [
    upstreamOrigin,
    "localhost:3000",
    "wholesalePrice",
    "/cart",
    "/checkout",
    "/account",
    "/manage",
    "/sign-in",
    "/sign-up",
    "/member",
    "/studio",
    "/api/",
    "/__clerk",
  ];
  return markers.find((marker) => value.includes(marker)) ?? null;
}

async function recordPublicDiscovery(
  productHtml: string,
  productRobotsHeader: string | null,
  contactHtml: string,
): Promise<void> {
  const productCanonical = `${publicOrigin}/products/${PRODUCT_ID}`;
  const productRobots = productHtml.match(/name="robots"[^>]*content="([^"]*)"/i)?.[1] ?? "";
  record(
    "shop metadata uses public shop-static assets",
    productHtml.includes(productCanonical) &&
      productHtml.includes('rel="canonical"') &&
      productHtml.includes("/shop-static/favicon-32x32.png") &&
      productHtml.includes("/shop-static/apple-touch-icon.png") &&
      productHtml.includes("/shop-static/site.webmanifest") &&
      productHtml.includes("/shop-static/opengraph-image") &&
      productHtml.includes("/shop-static/ths-logo.svg") &&
      productHtml.includes(`${publicOrigin}/shop-static/android-chrome-512x512.png`) &&
      !citesRootAsset(productHtml, "/favicon-32x32.png") &&
      !citesRootAsset(productHtml, "/site.webmanifest") &&
      !citesRootAsset(productHtml, "/opengraph-image") &&
      !productHtml.includes('"/icon?') &&
      !productHtml.includes("/apple-icon") &&
      !productHtml.includes("localhost:3000") &&
      !productHtml.includes(upstreamOrigin) &&
      !/noindex/i.test(productRobots) &&
      !(productRobotsHeader && /noindex/i.test(productRobotsHeader)),
    `canonical ${productHtml.includes(productCanonical)} robots ${productRobots || "absent"} header ${productRobotsHeader ?? "absent"}`,
  );

  record(
    "marketing metadata keeps root assets",
    contactHtml.includes("/favicon-32x32.png") &&
      contactHtml.includes("/opengraph-image") &&
      !contactHtml.includes("/shop-static/opengraph-image") &&
      !contactHtml.includes("/shop-static/site.webmanifest") &&
      !contactHtml.includes(upstreamOrigin) &&
      !contactHtml.includes("localhost:3000"),
    `contact icons ${contactHtml.includes("/favicon-32x32.png")}`,
  );

  const assetCases: Array<{ path: string; mime: RegExp; disk: string | null }> = [
    { path: "/shop-static/favicon-32x32.png", mime: /^image\/png/, disk: "public/shop-static/favicon-32x32.png" },
    { path: "/shop-static/apple-touch-icon.png", mime: /^image\/png/, disk: "public/shop-static/apple-touch-icon.png" },
    { path: "/shop-static/android-chrome-512x512.png", mime: /^image\/png/, disk: "public/shop-static/android-chrome-512x512.png" },
    { path: "/shop-static/ths-logo.svg", mime: /svg/, disk: "public/shop-static/ths-logo.svg" },
  ];
  for (const asset of assetCases) {
    const fetched = await fetchManual(`${publicOrigin}${asset.path}`);
    const type = fetched.response.headers.get("content-type") ?? "";
    const disk = asset.disk ? await readFile(path.join(shopDir, asset.disk)) : null;
    const same = disk ? sha256(disk) === sha256(fetched.bytes) : true;
    record(
      `public ${asset.path}`,
      fetched.response.status === 200 && asset.mime.test(type) && same,
      `status ${fetched.response.status} type ${type} disk ${same}`,
    );
  }

  const manifest = await fetchManual(`${publicOrigin}/shop-static/site.webmanifest`);
  let manifestOk = false;
  let manifestDetail = `status ${manifest.response.status}`;
  if (manifest.response.status === 200) {
    const parsed: unknown = JSON.parse(manifest.text);
    const icons =
      isRecord(parsed) && Array.isArray(parsed.icons) ? parsed.icons : [];
    const iconSources = icons.filter(isRecord).map((icon) => icon.src);
    manifestOk =
      isRecord(parsed) &&
      parsed.start_url === "/products" &&
      parsed.id === "/products" &&
      iconSources.every((src) => typeof src === "string" && src.startsWith("/shop-static/")) &&
      (manifest.response.headers.get("content-type") ?? "").includes("manifest") &&
      !manifest.text.includes(upstreamOrigin) &&
      !manifest.text.includes("localhost");
    manifestDetail = `status ${manifest.response.status} type ${manifest.response.headers.get("content-type")} start ${isRecord(parsed) ? String(parsed.start_url) : "invalid"}`;
  }
  record("shop manifest", manifestOk, manifestDetail);

  const shopOg = await fetchManual(`${publicOrigin}/shop-static/opengraph-image`);
  const marketingOg = await fetchManual(`${publicOrigin}/opengraph-image`);
  const shopOgSize = imageSize(shopOg.bytes);
  const marketingOgSize = imageSize(marketingOg.bytes);
  record(
    "open graph image ownership",
    shopOg.response.status === 200 &&
      marketingOg.response.status === 200 &&
      (shopOg.response.headers.get("content-type") ?? "").startsWith("image/png") &&
      (marketingOg.response.headers.get("content-type") ?? "").startsWith("image/") &&
      shopOgSize?.width === 1200 &&
      shopOgSize.height === 630 &&
      marketingOgSize !== null,
    `shop ${shopOg.response.status} ${shopOgSize?.width ?? 0}x${shopOgSize?.height ?? 0} marketing ${marketingOg.response.status} ${marketingOg.response.headers.get("content-type")}`,
  );

  const marketingIcon = await fetchManual(`${publicOrigin}/favicon-32x32.png`);
  record(
    "marketing root icon stays on marketing",
    marketingIcon.response.status === 200 &&
      (marketingIcon.response.headers.get("content-type") ?? "").startsWith("image/png"),
    `status ${marketingIcon.response.status} type ${marketingIcon.response.headers.get("content-type")}`,
  );

  const robots = await fetchManual(`${publicOrigin}/robots.txt`);
  const robotLines = robots.text.split("\n").map((line) => line.trim());
  const upstreamRobots = await fetchManual(`${upstreamOrigin}/robots.txt`);
  record(
    "composite robots",
    robots.response.status === 200 &&
      (robots.response.headers.get("content-type") ?? "").includes("text/plain") &&
      robotLines.includes("Allow: /products") &&
      robotLines.includes("Allow: /categories") &&
      robotLines.includes("Disallow: /cart") &&
      robotLines.includes("Disallow: /checkout") &&
      robotLines.includes("Disallow: /account") &&
      robotLines.includes("Disallow: /member") &&
      robotLines.includes("Disallow: /sign-in") &&
      robotLines.includes("Disallow: /sign-up") &&
      robotLines.includes("Disallow: /manage") &&
      robotLines.includes("Disallow: /__clerk") &&
      robotLines.includes("Disallow: /api/") &&
      robotLines.includes("Disallow: /studio") &&
      robotLines.includes("Disallow: /api/draft-mode") &&
      robotLines.includes(`Sitemap: ${publicOrigin}/sitemap.xml`) &&
      robotLines.includes(`Sitemap: ${publicOrigin}/shop-static/sitemap-index.xml`) &&
      !robotLines.some((line) => line.startsWith("Disallow: /products")) &&
      !robotLines.some((line) => line.startsWith("Disallow: /categories")) &&
      !robots.text.includes(upstreamOrigin) &&
      !robots.text.includes("localhost:3000") &&
      upstreamRobots.response.status === 200 &&
      upstreamRobots.text.includes("Disallow: /") &&
      !upstreamRobots.text.includes("Sitemap:") &&
      !upstreamRobots.response.headers.get("x-robots-tag"),
    `public ${robots.response.status} upstream ${upstreamRobots.response.status}`,
  );

  const quote = await fetchManual(`${publicOrigin}/request-a-quote`);
  record(
    "public marketing pages stay indexable",
    quote.response.status === 200 && isIndexFollow(contactHtml) && isIndexFollow(quote.text),
    `contact ${metaNamed(contactHtml, "robots") || "absent"} quote ${metaNamed(quote.text, "robots") || "absent"}`,
  );

  const writesBefore = catalogEvents.filter((line) => line.startsWith("REJECT write")).length;
  const listings = await fetchManual(`${publicOrigin}/manage/listings`);
  const writesAfter = catalogEvents.filter((line) => line.startsWith("REJECT write")).length;
  const listingRobots = metaNamed(listings.text, "robots");
  const listingGooglebot = metaNamed(listings.text, "googlebot");
  const listingHeader = listings.response.headers.get("x-robots-tag") ?? "";
  const listingLog = (await readFile(shopRequestLog, "utf8").catch(() => ""))
    .split("\n")
    .filter((line) => line.includes("/manage"));
  record(
    "management listings stay noindex",
    listings.response.status === 200 &&
      listings.text.includes("Retail listings") &&
      listings.text.includes("Save listing") &&
      !listings.text.includes("We can't find that page") &&
      hasNoIndex(listings.text) &&
      (listingGooglebot === "" || /(?:^|,\s*)noindex(?:,|$)/i.test(listingGooglebot)) &&
      (listingHeader === "" || /noindex/i.test(listingHeader)) &&
      writesAfter === writesBefore &&
      listingLog.some((line) => line.startsWith("GET /manage/listings") && line.includes("no-action")) &&
      !listingLog.some((line) => line.startsWith("POST ")),
    `status ${listings.response.status} robots ${listingRobots || "absent"} googlebot ${listingGooglebot || "absent"} header ${listingHeader || "absent"} writes ${writesAfter - writesBefore} shop ${listingLog.length} wholesale ${listings.text.includes("77.77")}`,
  );
  const listingOg =
    listings.text.match(/property="og:image"[^>]*content="([^"]*)"/i)?.[1] ??
    listings.text.match(/content="([^"]*)"[^>]*property="og:image"/i)?.[1] ??
    "absent";
  const listingTwitter =
    listings.text.match(/name="twitter:image"[^>]*content="([^"]*)"/i)?.[1] ??
    listings.text.match(/content="([^"]*)"[^>]*name="twitter:image"/i)?.[1] ?? "absent";
  const managementImage = `${publicOrigin}/shop-static/opengraph-image`;
  record(
    "management social URLs stay on the public origin",
    listings.response.status === 200 &&
      !listings.text.includes("localhost") &&
      listingOg.startsWith(managementImage) &&
      listingTwitter.startsWith(managementImage),
    `og ${listingOg} twitter ${listingTwitter}`,
  );

  const editorial = await fetchManual(`${publicOrigin}/sitemap.xml`);
  const editorialLocs = xmlLocs(editorial.text);
  record(
    "editorial sitemap",
    editorial.response.status === 200 &&
      (editorial.response.headers.get("content-type") ?? "").includes("xml") &&
      isUrlSet(editorial.text) &&
      editorialLocs.some((loc) => loc.startsWith(publicOrigin)) &&
      editorialLocs.every((loc) => loc.startsWith(publicOrigin)) &&
      !editorialLocs.some((loc) => loc.includes("/products") || loc.includes("/shop-static")) &&
      privateDiscoveryLeak(editorial.text) === null,
    `status ${editorial.response.status} urls ${editorialLocs.length} leak ${privateDiscoveryLeak(editorial.text) ?? "none"}`,
  );

  const catalog = await fetchManual(`${publicOrigin}/shop-static/catalog/sitemap.xml`);
  const catalogLocs = xmlLocs(catalog.text);
  record(
    "catalog sitemap",
    catalog.response.status === 200 &&
      (catalog.response.headers.get("content-type") ?? "").includes("xml") &&
      isUrlSet(catalog.text) &&
      catalogLocs.includes(`${publicOrigin}/products`) &&
      catalogLocs.includes(`${publicOrigin}/categories`) &&
      catalogLocs.includes(`${publicOrigin}/categories/${CATEGORY_SLUG}`) &&
      !catalogLocs.some((loc) => loc.includes("/products/")) &&
      !catalogLocs.some((loc) => loc.includes("/contact")) &&
      privateDiscoveryLeak(catalog.text) === null,
    `status ${catalog.response.status} urls ${catalogLocs.length} leak ${privateDiscoveryLeak(catalog.text) ?? "none"}`,
  );

  const index = await fetchManual(`${publicOrigin}/shop-static/sitemap-index.xml`);
  const indexLocs = xmlLocs(index.text);
  const indexCache = index.response.headers.get("cache-control") ?? "";
  record(
    "catalog sitemap index",
    index.response.status === 200 &&
      (index.response.headers.get("content-type") ?? "").includes("xml") &&
      isSitemapIndex(index.text) &&
      indexLocs.includes(`${publicOrigin}/shop-static/catalog/sitemap.xml`) &&
      indexLocs.includes(`${publicOrigin}/products/sitemap/0.xml`) &&
      !indexCache.includes("no-store") &&
      privateDiscoveryLeak(index.text) === null,
    `status ${index.response.status} type ${index.response.headers.get("content-type")} cache ${indexCache || "absent"} locs ${indexLocs.length}`,
  );

  const shard = await fetchManual(`${publicOrigin}/products/sitemap/0.xml`);
  const shardLocs = xmlLocs(shard.text);
  record(
    "product sitemap shard",
    shard.response.status === 200 &&
      (shard.response.headers.get("content-type") ?? "").includes("xml") &&
      isUrlSet(shard.text) &&
      shardLocs.includes(`${publicOrigin}/products/${PRODUCT_ID}`) &&
      shardLocs.every((loc) => loc.startsWith(`${publicOrigin}/products/`)) &&
      privateDiscoveryLeak(shard.text) === null,
    `status ${shard.response.status} urls ${shardLocs.length} leak ${privateDiscoveryLeak(shard.text) ?? "none"}`,
  );

  const llms = await fetchManual(`${publicOrigin}/llms.txt`);
  record(
    "llms stays marketing",
    llms.response.status === 200 &&
      (llms.response.headers.get("content-type") ?? "").includes("text/plain") &&
      llms.text.includes(publicOrigin) &&
      !llms.text.includes(upstreamOrigin) &&
      !llms.text.includes("localhost:3000"),
    `status ${llms.response.status}`,
  );

  const shopLog = await readFile(shopRequestLog, "utf8").catch(() => "");
  record(
    "shop served its namespaced assets",
    ["/shop-static/favicon-32x32.png", "/shop-static/site.webmanifest", "/shop-static/opengraph-image", "/shop-static/catalog/sitemap.xml", "/shop-static/sitemap-index.xml"].every(
      (path) => shopLog.includes(`GET ${path}`),
    ),
    "shop request log",
  );
}

async function rehearseStandaloneRollback(publicPort: number, upstreamPort: number): Promise<void> {
  stopProcess(marketingServer);
  stopProcess(shopServer);
  await Promise.all([waitPortClosed(publicPort), waitPortClosed(upstreamPort)]);
  await rm(path.join(shopDir, ".next"), { recursive: true, force: true });
  await rm(path.join(marketingDir, ".next"), { recursive: true, force: true });
  const marketingEnv = childEnv(
    {
      NEXT_PUBLIC_SITE_URL: publicOrigin,
      NEXT_PUBLIC_MARKETING_URL: publicOrigin,
      NEXT_PUBLIC_SHOP_URL: upstreamOrigin,
      THS_SITE_INDEXING: "private",
    },
    "standalone",
  );
  const shopEnv = childEnv(
    {
      NEXT_PUBLIC_SITE_URL: upstreamOrigin,
      NEXT_PUBLIC_MARKETING_URL: publicOrigin,
      NEXT_PUBLIC_SHOP_URL: upstreamOrigin,
      NEXT_PUBLIC_CONVEX_URL: catalogOrigin,
      THS_SITE_INDEXING: "private",
    },
    "standalone",
  );
  const marketingBuildLog = path.join(privateDir, "standalone-marketing-build.log");
  const shopBuildLog = path.join(privateDir, "standalone-shop-build.log");
  const marketingBuild = startLogged(["build"], marketingDir, marketingEnv, marketingBuildLog);
  const shopBuild = startLogged(["build"], shopDir, shopEnv, shopBuildLog);
  await Promise.all([
    waitExit(marketingBuild, marketingBuildLog, "standalone marketing build"),
    waitExit(shopBuild, shopBuildLog, "standalone shop build"),
  ]);
  const marketingStartLog = path.join(privateDir, "standalone-marketing-start.log");
  const shopStartLog = path.join(privateDir, "standalone-shop-start.log");
  marketingServer = startLogged(
    ["start", "--hostname", "127.0.0.1", "--port", String(publicPort)],
    marketingDir,
    marketingEnv,
    marketingStartLog,
  );
  shopServer = startLogged(
    ["start", "--hostname", "127.0.0.1", "--port", String(upstreamPort)],
    shopDir,
    shopEnv,
    shopStartLog,
  );
  await Promise.all([
    waitReady(marketingServer, marketingStartLog, publicPort, "standalone marketing"),
    waitReady(shopServer, shopStartLog, upstreamPort, "standalone shop"),
  ]);
  const products = await fetchManual(`${publicOrigin}/products`);
  const robots = await fetchManual(`${publicOrigin}/robots.txt`);
  const robotLines = robots.text.split("\n").map((line) => line.trim());
  record(
    "standalone marketing releases shop routes",
    products.response.status === 404 &&
      products.text.includes("We can't find that page") &&
      !products.text.includes("Medical product catalog") &&
      robotLines.includes("Disallow: /") &&
      !robotLines.some((line) => line.startsWith("Sitemap:")) &&
      !robots.text.includes("/shop-static/sitemap-index.xml"),
    `products ${products.response.status}`,
  );
  const product = await fetchManual(`${upstreamOrigin}/products/${PRODUCT_ID}`);
  const contact = await fetchManual(`${publicOrigin}/contact`);
  const quote = await fetchManual(`${publicOrigin}/request-a-quote`);
  const shopRobots = await fetchManual(`${upstreamOrigin}/robots.txt`);
  record(
    "private builds keep marketing and shop pages noindex",
    contact.response.status === 200 && quote.response.status === 200 &&
      product.response.status === 200 && hasNoIndex(contact.text) &&
      hasNoIndex(quote.text) && hasNoIndex(product.text) &&
      shopRobots.text.includes("Disallow: /") && !shopRobots.text.includes("Sitemap:"),
    "private standalone contact, quote, and product HTML plus both robots documents",
  );
  const chunk = staticPaths(product.text).find((item) => item.endsWith(".js"));
  const chunkBody = chunk ? await fetchManual(`${upstreamOrigin}${chunk}`) : null;
  record(
    "standalone shop keeps legacy asset URLs",
    product.response.status === 200 &&
      product.text.includes(`${upstreamOrigin}/products/${PRODUCT_ID}`) &&
      product.text.includes('rel="canonical"') &&
      product.text.includes("/favicon-32x32.png") &&
      product.text.includes("/site.webmanifest") &&
      product.text.includes("/opengraph-image") &&
      product.text.includes("/ths-logo.svg") &&
      !product.text.includes("/shop-static/") &&
      chunk !== undefined &&
      chunk.startsWith("/_next/static/") &&
      chunkBody?.response.status === 200,
    `status ${product.response.status} chunk ${chunk ?? "missing"}`,
  );
  const legacyIcon = await fetchManual(`${upstreamOrigin}/favicon-32x32.png`);
  record(
    "standalone legacy icon",
    legacyIcon.response.status === 200 &&
      (legacyIcon.response.headers.get("content-type") ?? "").startsWith("image/png"),
    `status ${legacyIcon.response.status} type ${legacyIcon.response.headers.get("content-type")}`,
  );
}

async function main(): Promise<void> {
  startingHead = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: repoRoot,
    encoding: "utf8",
  }).trim();
  await mkdir(privateDir, { recursive: true });
  await mkdir(evidenceDir, { recursive: true });
  const catalogPort = await choosePort(3222, []);
  const publicPort = await choosePort(3002, [catalogPort]);
  const upstreamPort = await choosePort(3000, [publicPort, catalogPort]);
  publicOrigin = `http://127.0.0.1:${publicPort}`;
  upstreamOrigin = `http://127.0.0.1:${upstreamPort}`;
  await startCatalogFixture(catalogPort);
  await assertCatalogFixture();
  catalogEvents.length = 0;
  console.log(`public ${publicOrigin} upstream ${upstreamOrigin} catalog ${catalogOrigin}`);

  const shared = childEnv({
    NEXT_PUBLIC_SITE_URL: publicOrigin,
    NEXT_PUBLIC_MARKETING_URL: "https://stale-marketing.invalid",
    NEXT_PUBLIC_SHOP_URL: upstreamOrigin,
    SHOP_UPSTREAM_ORIGIN: upstreamOrigin,
  });
  const shopEnv = { ...shared, NEXT_PUBLIC_CONVEX_URL: catalogOrigin };

  const marketingBuildLog = path.join(privateDir, "marketing-build.log");
  const shopBuildLog = path.join(privateDir, "shop-build.log");
  await rm(path.join(shopDir, ".next"), { recursive: true, force: true });
  const marketing = startLogged(["build"], marketingDir, shared, marketingBuildLog);
  const shop = startLogged(["build"], shopDir, shopEnv, shopBuildLog);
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
  shopServer = startLogged(
    ["start", "--hostname", "127.0.0.1", "--port", String(upstreamPort)],
    shopDir,
    { ...shopEnv, M4_REQUEST_LOG: shopRequestLog },
    shopStartLog,
  );
  marketingServer = startLogged(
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
  const homeMarketing =
    home.response.status === 200 &&
    home.text.includes("Medical supplies for clinics") &&
    !home.text.includes("This page is not in the catalog") &&
    !home.text.includes("Medical product catalog");
  record(
    "marketing root fallback",
    homeMarketing,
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
    "composite links use validated public origin",
    contact.text.includes(`href="${publicOrigin}/cart"`) &&
      contact.text.includes(`href="${publicOrigin}/products"`) &&
      !contact.text.includes(`href="${upstreamOrigin}/cart"`) &&
      !contact.text.includes('href="https://stale-marketing.invalid'),
    "stale standalone marketing/shop origin settings must not override composite routing",
  );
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
    (payment.response.status === 401 || payment.response.status === 500) &&
      !payment.text.includes("payment succeeded"),
    `status ${payment.response.status}; config or Clerk gate; not a completed payment`,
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
  const accountIsMarketing404 =
    account.response.status === 404 && account.text.includes("We can't find that page");
  record(
    "account reaches shop boundary",
    !accountIsMarketing404,
    `status ${account.response.status}; shop boundary only`,
  );
  record(
    "signed-in session not established",
    !account.text.includes("Welcome back") && !account.text.includes("Sign out"),
    `status ${account.response.status}; a 500 from the synthetic Clerk key is not authenticated functionality`,
  );

  const productPage = await fetchManual(`${publicOrigin}/products/${PRODUCT_ID}`);
  const productRendered =
    productPage.response.status === 200 &&
    productPage.text.includes(PRODUCT_TITLE) &&
    productPage.text.includes("Add to cart") &&
    productPage.text.includes(PRODUCT_SKU) &&
    productPage.text.includes(PRODUCT_ID) &&
    productPage.text.includes(PRODUCT_DESCRIPTION) &&
    productPage.text.includes("$9.50") &&
    productPage.text.includes("$12.50") &&
    productPage.text.includes("In stock") &&
    productPage.text.includes(`<title>${PRODUCT_TITLE}`) &&
    !productPage.text.includes("77.77") &&
    !productPage.text.includes("wholesalePrice") &&
    !productPage.text.includes("convex.cloud") &&
    !productPage.text.includes("cheerful-crow");
  record(
    "rendered product detail",
    productRendered,
    `status ${productPage.response.status} title ${productPage.text.includes(PRODUCT_TITLE)} add ${productPage.text.includes("Add to cart")} sku ${productPage.text.includes(PRODUCT_SKU)} wholesale-hidden ${!productPage.text.includes("77.77")}`,
  );
  await recordPublicDiscovery(
    productPage.text,
    productPage.response.headers.get("x-robots-tag"),
    contact.text,
  );

  const ids = await actionIds();
  const productChunks = await renderedShopScripts(productPage.text);
  let addChunkPath = "";
  for (const [chunk, text] of productChunks) {
    if (text.includes(ids.add)) {
      addChunkPath = chunk;
      break;
    }
  }
  record(
    "rendered product emits add action",
    addChunkPath.length > 0 && productChunks.get(addChunkPath)?.includes(ids.add) === true,
    addChunkPath || `add id absent from ${productChunks.size} product chunks`,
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
        sku: PRODUCT_SKU,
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
      shopLines.some((line) => line.startsWith(`GET /products/${PRODUCT_ID}`)) &&
      shopLines.some((line) => line.startsWith(`POST /products/${PRODUCT_ID}`) && line.includes(" action ")) &&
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

  try {
    await rehearseStandaloneRollback(publicPort, upstreamPort);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    record("standalone rollback rehearsal", false, redact(message).slice(-2000));
  }

  const upstreamLeak = checks.some((check) => containsUpstream(check.detail) && check.name.includes("redirect"));
  if (upstreamLeak) record("upstream host leak", false, "a redirect detail contained the upstream origin");

  const evidence = {
    unit: "M4",
    scope: "local asset ownership, discovery, and rollback rehearsal",
    indexing:
      "THS_SITE_INDEXING=public for this proof only. An unset value is private. Direct upstream indexing is not solved.",
    passed: checks.every((check) => check.ok),
    startingHead,
    publicOrigin,
    upstreamOrigin,
    topology: "composite",
    backend: "none — no Convex deployment was selected",
    catalog: catalogReceipt(),
    sanity: {
      mode: "published-read-only",
      projectId: SANITY_PROJECT,
      dataset: SANITY_DATASET,
      anonymousHomepage404: home.response.status === 404,
    },
    clerk:
      "structurally valid publishable key in the probe process only; secret scrubbed; a 500 is not authenticated functionality",
    authenticatedFunctionality: false,
    scrubbedEnv: [...scrubbedKeys],
    optimizer: checks.find((check) => check.name === "shop optimizer bytes") ?? null,
    remoteImages: "not requested — remote optimizer coverage is unavailable in this unit",
    cookieAttributeNames: addedCookie?.attributes ?? [],
    cookieDomain: domainSet,
    actionIds: {
      add: ids.add,
      update: ids.update,
      manifestIds: ids.manifestIds,
      renderedAddChunk: addChunkPath,
    },
    collisions,
    checks,
    openGates: [
      "browser interaction — this proof is CLI HTTP only",
      "mocked catalog fixture is not Convex persistence or live inventory",
      "signed-in Clerk and WMS — account and payment 500s are not authenticated functionality",
      "performance",
      "hosted cache and hosted rollback — the local rehearsal rebuilds loopback processes only",
      "direct upstream indexing — shop composite robots disallow all, but noindex headers are not host-matched because they would ride the rewrite. Hosted protection is unresolved",
      "shop /manage authorization is a separate deployment gate — routing and noindex are not staff authorization",
      "fallback business content is available; hosted content review remains a cutover gate",
      "remote image optimizer",
      "no Vercel project was provisioned and no deployment ran",
    ],
    notClaimed: "M4 migration is not complete and no public cutover was performed.",
  };
  await writeFile(path.join(evidenceDir, "loopback.json"), `${JSON.stringify(evidence, null, 2)}\n`);
  await writeFile(path.join(evidenceDir, "loopback.md"), renderMarkdown(evidence, shopLines.length));
  if (!evidence.passed) {
    process.exitCode = 1;
    console.error("M4 loopback proof failed. Evidence retained.");
  }
}

function renderMarkdown(
  evidence: {
    passed: boolean;
    startingHead: string;
    publicOrigin: string;
    upstreamOrigin: string;
    checks: Check[];
    collisions: Array<Record<string, string | number>>;
    openGates: string[];
    catalog: ReturnType<typeof catalogReceipt>;
    actionIds: { add: string; update: string; manifestIds: number; renderedAddChunk: string };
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

Starting head \`${evidence.startingHead}\`. Public origin \`${evidence.publicOrigin}\`. Shop upstream \`${evidence.upstreamOrigin}\`. Catalog fixture \`${evidence.catalog.origin}\`. No Convex deployment was selected. Sanity was read anonymously from published \`${SANITY_PROJECT}/${SANITY_DATASET}\` only. Inherited deployment, mail, payment, and shipping variables were set empty before Next loaded local env files. The cart cookie value is not recorded.

Catalog data source: ${evidence.catalog.label} Protocol \`${evidence.catalog.protocol}\`. Persistence \`${evidence.catalog.persistence}\`. Live inventory \`${evidence.catalog.liveInventory}\`. Cloud proxy \`${evidence.catalog.cloudProxy}\`. Allowed reads ${evidence.catalog.allowed}. Rejected unknown reads ${evidence.catalog.rejectedQueries}. Rejected writes ${evidence.catalog.rejectedWrites}.

Shop request log lines: ${shopLines}. Action ids come from server-reference-manifest exported names and must also appear in a client chunk emitted by the rendered product page: add \`${evidence.actionIds.add}\` in \`${evidence.actionIds.renderedAddChunk}\`, update \`${evidence.actionIds.update}\`.

The production product route renders the labeled synthetic row through the public origin. The probe reads that page's add-action id from the client chunk the page serves, posts that action with the rendered product identity, then renders the cart and updates the quantity. This is mocked catalog data, not Convex persistence or live inventory. A separate GET /manage/listings checks the management document's robots meta and does not submit the form or call a management mutation. Foreign-origin rejection requires a request-specific CSRF diagnostic and no replacement cart cookie. Account and payment failures are not authenticated functionality. Browser interaction was not run.

| Check | Result | Detail |
| --- | --- | --- |
${rows}

## Root file overlap

Shop metadata files are also served under \`/shop-static\`. Root copies stay for standalone mode and for the optimizer. This table records that overlap. It does not remove marketing's root files.

| Path | Kind | Same bytes | Public status | Upstream status |
| --- | --- | --- | --- | --- |
${collisionRows}

## Open gates

${evidence.openGates.map((gate) => `- ${gate}`).join("\n")}

To return to standalone mode, unset \`THS_SITE_TOPOLOGY\` and \`NEXT_PUBLIC_THS_SITE_TOPOLOGY\`, rebuild both apps, and restart them with standalone origins. Changing runtime environment variables alone does not replace compiled asset URLs. Standalone configs omit the marketing rewrites, shop asset prefix, image path, and allowed action origins. This script rehearses that rebuild on loopback after the composite checks. The pre-M4 shop deployment remains the public front door. Hosted rollback was not run.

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
      `${JSON.stringify(
        {
          unit: "M4",
          passed: false,
          startingHead,
          publicOrigin,
          upstreamOrigin,
          catalog: catalogReceipt(),
          authenticatedFunctionality: false,
          failure: failureExcerpt,
          checks,
        },
        null,
        2,
      )}\n`,
    );
    await writeFile(
      path.join(evidenceDir, "loopback.md"),
      `# M4 local routing loopback\n\nStarting head \`${startingHead}\`.\n\nThe proof stopped before a complete pass. This receipt records the current failure. Catalog source: ${catalogReceipt().label}\n\n\`\`\`\n${failureExcerpt}\n\`\`\`\n`,
    );
    process.exitCode = 1;
  })
  .finally(() => {
    stopChildren();
  });
