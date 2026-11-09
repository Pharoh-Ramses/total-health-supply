import {
  QBO_SIGNATURE_HEADER,
  READ_PAGE_BYTE_BUDGET,
  READ_REPLY_BYTE_LIMIT,
  deriveBridgeKey,
  openEnvelope,
  type ReadPage,
  type ReadStart,
} from "@ths/backend/qbo-protocol";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const protect = vi.hoisted(() => {
  process.env.WMS_ADMIN_ORG_SLUG = "admin";
  return vi.fn();
});

vi.mock("@clerk/nextjs/server", () => ({
  auth: { protect },
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));

import { readInventory } from "@/lib/inventory-read";
import { problemText } from "@/lib/quickbooks-copy";

import { POST } from "./route";

const ENV_NAMES = [
  "INTUIT_DEV_CLIENT_ID",
  "INTUIT_DEV_CLIENT_SECRET",
  "INTUIT_PROD_CLIENT_ID",
  "INTUIT_PROD_CLIENT_SECRET",
  "NEXT_PUBLIC_CONVEX_SITE_URL",
  "INTUIT_ENVIRONMENT",
  "INTUIT_REDIRECT_URI",
  "WMS_ADMIN_ORG_SLUG",
] as const;
const saved = new Map(ENV_NAMES.map((name) => [name, process.env[name]]));
const ORIGIN = "http://localhost:3001";
const BRIDGE = "https://example.convex.site/qbo/bridge";
const VERCEL_RESPONSE_LIMIT = 4_500_000;
const CURSOR = `${"e".repeat(3_000)}.${"A".repeat(43)}`;

const started: ReadStart = {
  kind: "started",
  environment: "sandbox",
  realmId: "9341458571050758",
  companyName: "Sandbox Clinic",
  startedAt: 1_762_600_000_000,
  expiresAt: 1_762_601_200_000,
  qboCount: 2,
  qboSource: { kind: "refresh" },
  cursors: { levels: CURSOR, skus: CURSOR, qbo: CURSOR },
};

beforeEach(() => {
  for (const name of ENV_NAMES) delete process.env[name];
  process.env.WMS_ADMIN_ORG_SLUG = "admin";
  process.env.INTUIT_DEV_CLIENT_ID = "dev-client";
  process.env.INTUIT_DEV_CLIENT_SECRET = "dev-secret";
  process.env.INTUIT_PROD_CLIENT_ID = "prod-client";
  process.env.INTUIT_PROD_CLIENT_SECRET = "prod-secret";
  process.env.NEXT_PUBLIC_CONVEX_SITE_URL = "https://example.convex.site";
  protect.mockResolvedValue({ userId: "user_1", orgId: "org_admin", orgSlug: "admin" });
  vi.spyOn(globalThis, "fetch").mockImplementation(() => {
    throw new Error("bridge fetch");
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const [name, value] of saved) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

test("the inventory route checks the session and the admin org before any bridge call", async () => {
  protect.mockRejectedValue(new Error("UNAUTHENTICATED"));
  await expect(POST(ask({ op: "start" }))).rejects.toThrow("UNAUTHENTICATED");
  protect.mockResolvedValue({ userId: "user_1", orgId: "org_other", orgSlug: "other" });
  await expect(POST(ask({ op: "start" }))).rejects.toThrow("REDIRECT:/access");
  expect(fetch).not.toHaveBeenCalled();
});

test("a cross-origin, non-JSON, oversized, or malformed request reaches no bridge", async () => {
  expect((await POST(ask({ op: "start" }, { origin: "https://evil.example" }))).status).toBe(403);
  expect((await POST(ask({ op: "start" }, { contentType: "text/plain" }))).status).toBe(415);
  expect((await POST(ask({ op: "page", cursor: CURSOR, pad: "x".repeat(9_000) }))).status).toBe(400);
  expect((await POST(ask({ op: "page", cursor: "not a cursor" }))).status).toBe(400);
  expect((await POST(ask({ op: "page", cursor: `${"e".repeat(4_100)}.${"A".repeat(43)}` }))).status).toBe(400);
  expect((await POST(ask({ op: "start", environment: "production" }))).status).toBe(400);
  expect((await POST(new Request(`${ORIGIN}/api/quickbooks/inventory`, { method: "POST", headers: { "content-type": "application/json" }, body: "{" }))).status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});

test("a production start signs one request with the production pair and returns the start as sent", async () => {
  process.env.INTUIT_ENVIRONMENT = "production";
  process.env.INTUIT_REDIRECT_URI = "https://total-health-supply-wms.vercel.app/api/quickbooks/callback";
  const production = { ...started, environment: "production" as const };
  vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ start: production }), { status: 200 }));

  const response = await POST(ask({ op: "start" }));
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({ kind: "start", start: production });
  const [target, init] = vi.mocked(fetch).mock.calls[0] ?? [];
  expect(String(target)).toBe(BRIDGE);
  const body = String(init?.body);
  expect(body.includes("prod-secret")).toBe(false);
  const signature = new Headers(init?.headers).get(QBO_SIGNATURE_HEADER);
  expect(await openEnvelope(await deriveBridgeKey("prod-client", "prod-secret"), body, signature, Date.now())).toMatchObject({
    ok: true,
    envelope: { actor: { userId: "user_1", orgId: "org_admin" }, request: { op: "inventory_start", environment: "production" } },
  });
  expect(await openEnvelope(await deriveBridgeKey("dev-client", "dev-secret"), body, signature, Date.now())).toEqual({
    ok: false,
    reason: "bad_signature",
  });
});

test("the largest page the bridge can send crosses the route with its exact byte length, far under Vercel's limit", async () => {
  const skuRows = worstSkuRows();
  const itemRows = worstItems();
  const sizes: Record<string, number> = {};
  for (const [name, page] of [
    ["skus", { kind: "skus", page: 66, rows: skuRows, next: CURSOR }],
    ["qbo", { kind: "qbo", page: 3, items: itemRows, next: CURSOR }],
  ] satisfies Array<[string, ReadPage]>) {
    expect(new TextEncoder().encode(JSON.stringify("rows" in page ? page.rows : page.items)).byteLength).toBeLessThanOrEqual(
      READ_PAGE_BYTE_BUDGET,
    );
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ page }), { status: 200 }));
    const response = await POST(ask({ op: "page", cursor: CURSOR }));
    const bytes = new Uint8Array(await response.arrayBuffer()).byteLength;
    expect(response.headers.get("content-length")).toBe(String(bytes));
    expect(bytes).toBeLessThanOrEqual(READ_REPLY_BYTE_LIMIT);
    sizes[name] = bytes;
  }
  expect(READ_REPLY_BYTE_LIMIT * 3).toBeLessThanOrEqual(VERCEL_RESPONSE_LIMIT);
  console.info("[route] worst-case page body bytes", sizes);

  const tooBig = { kind: "skus", page: 7, rows: [...skuRows, ...skuRows], next: null } satisfies ReadPage;
  vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ page: tooBig }), { status: 200 }));
  expect(await (await POST(ask({ op: "page", cursor: CURSOR }))).json()).toEqual({
    kind: "page",
    page: { kind: "stopped", stop: { kind: "page_too_large", source: "skus", page: 7 } },
  });
});

test("bridge refusals and unreadable replies become named problems, never a page", async () => {
  const reply = (status: number, body: unknown) => vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));
  const page = async () => (await POST(ask({ op: "page", cursor: CURSOR }))).json();

  reply(200, { page: { kind: "skus", page: 0, rows: [{ id: "k1", sku: "A", title: "A", status: "gone", qboItemId: null }], next: null } });
  expect(await page()).toEqual({ kind: "blocked", problems: [problemText({ kind: "reply_invalid" })] });

  reply(409, { error: "environment_mismatch", configured: "production" });
  expect(await page()).toEqual({
    kind: "blocked",
    problems: ["Convex is set to production, and this WMS is set to sandbox. Set INTUIT_ENVIRONMENT the same way in both places."],
  });

  reply(503, {
    error: "missing_config",
    problem: { kind: "missing", environment: "sandbox", names: ["INTUIT_DEV_CLIENT_ID", "INTUIT_DEV_CLIENT_SECRET"] },
    legacyPresent: true,
  });
  expect(await page()).toEqual({
    kind: "blocked",
    problems: [
      problemText({ kind: "missing", runtime: "convex", environment: "sandbox", names: ["INTUIT_DEV_CLIENT_ID", "INTUIT_DEV_CLIENT_SECRET"] }),
      problemText({ kind: "legacy_names", runtime: "convex" }),
    ],
  });

  reply(401, { error: "bad_signature" });
  expect(await page()).toEqual({ kind: "blocked", problems: [problemText({ kind: "credentials_differ", environment: "sandbox" })] });

  process.env.INTUIT_ENVIRONMENT = "production";
  const callsBefore = vi.mocked(fetch).mock.calls.length;
  expect(await page()).toEqual({ kind: "blocked", problems: [problemText({ kind: "redirect_required" })] });
  expect(vi.mocked(fetch).mock.calls.length).toBe(callsBefore);
});

test("the browser reader drives the route to a complete report and shows nothing before every page arrives", async () => {
  const pages = new Map<string, ReadPage>([
    ["levels", { kind: "levels", page: 0, rows: [{ skuId: "k1", location: "counted", onHand: 4 }], next: null }],
    ["skus", { kind: "skus", page: 0, rows: [{ id: "k1", sku: "GLV-1", title: "Gloves", status: "active", qboItemId: null }], next: null }],
    ["qbo", { kind: "qbo_last", page: 0, items: [item("1", "glv-1", 4.5), item("2", "QBO-ONLY", 1)], countAtEnd: 2 }],
  ]);
  const cursors = { levels: cursorFor("l"), skus: cursorFor("s"), qbo: cursorFor("q") };
  const sourceOf = new Map(Object.entries(cursors).map(([source, cursor]) => [cursor, source]));
  routeBridge(async (request) => {
    if (request.op === "inventory_start") return { start: { ...started, cursors } };
    return { page: pages.get(sourceOf.get(request.cursor ?? "") ?? "") };
  });
  const progress: number[] = [];
  const outcome = await readInventory("update", new AbortController().signal, (step) => progress.push(step.qbo + step.skus + step.levels));
  expect(outcome).toMatchObject({
    kind: "complete",
    report: {
      realmId: "9341458571050758",
      qbo: { items: 2, pages: 1, countAtEnd: 2 },
      wms: { skus: 1, levels: 1, pages: 2 },
      rows: [
        { kind: "differs", key: "glv-1", difference: "0.5", skuTextDiffers: true },
        { kind: "only_qbo", key: "qbo-only" },
      ],
    },
  });
  expect(progress.length).toBe(3);
});

test("the browser reader reports a stopped page, a lost session, or an abort, and never a partial report", async () => {
  routeBridge(async (request) =>
    request.op === "inventory_start"
      ? { start: started }
      : { page: { kind: "stopped", stop: { kind: "expired" } } },
  );
  expect(await readInventory("update", new AbortController().signal, () => {})).toEqual({ kind: "stopped", stop: { kind: "expired" } });

  vi.mocked(fetch).mockResolvedValueOnce(new Response("<html>sign in</html>", { status: 200, headers: { "content-type": "text/html" } }));
  expect(await readInventory("update", new AbortController().signal, () => {})).toEqual({
    kind: "failed",
    failure: { kind: "request_failed", status: 200 },
  });

  const controller = new AbortController();
  vi.mocked(fetch).mockImplementationOnce(async () => {
    controller.abort();
    throw new DOMException("aborted", "AbortError");
  });
  expect(await readInventory("update", controller.signal, () => {})).toEqual({ kind: "failed", failure: { kind: "aborted" } });
});

test("a saved visit asks the bridge only for the saved read and reports where the QuickBooks data came from", async () => {
  const cursors = { levels: cursorFor("l"), skus: cursorFor("s"), qbo: cursorFor("q") };
  const savedStart: ReadStart = { ...started, qboSource: { kind: "saved", finishedAt: 1_762_500_000_000 }, cursors };
  const pages = new Map<string, ReadPage>([
    [cursors.levels, { kind: "levels", page: 0, rows: [], next: null }],
    [cursors.skus, { kind: "skus", page: 0, rows: [], next: null }],
    [cursors.qbo, { kind: "qbo_last", page: 0, items: [item("1", "A", 1)], countAtEnd: 1 }],
  ]);
  const ops: string[] = [];
  routeBridge(async (request) => {
    ops.push(request.op);
    if (request.op === "inventory_saved") return { start: savedStart };
    return { page: pages.get(request.cursor ?? "") };
  });
  const outcome = await readInventory("saved", new AbortController().signal, () => {});
  expect(outcome).toMatchObject({ kind: "complete", report: { qboSource: { kind: "saved", finishedAt: 1_762_500_000_000 } } });
  expect(ops).toEqual(["inventory_saved", "inventory_page", "inventory_page", "inventory_page"]);

  routeBridge(async () => ({ start: { kind: "stopped", stop: { kind: "no_saved_read" } } }));
  expect(await readInventory("saved", new AbortController().signal, () => {})).toEqual({
    kind: "stopped",
    stop: { kind: "no_saved_read" },
  });
  expect((await POST(ask({ op: "saved", cursor: CURSOR }))).status).toBe(400);
});

function ask(body: unknown, options: { origin?: string; contentType?: string } = {}): Request {
  return new Request(`${ORIGIN}/api/quickbooks/inventory`, {
    method: "POST",
    headers: { origin: options.origin ?? ORIGIN, "content-type": options.contentType ?? "application/json" },
    body: JSON.stringify(body),
  });
}

function routeBridge(answer: (request: { op: string; cursor?: string }) => Promise<unknown>) {
  vi.mocked(fetch).mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === "/api/quickbooks/inventory") {
      return POST(new Request(`${ORIGIN}${url}`, { method: "POST", headers: { origin: ORIGIN, ...init?.headers }, body: init?.body }));
    }
    if (url !== BRIDGE) throw new Error(`unexpected fetch ${url}`);
    const envelope = JSON.parse(String(init?.body)) as { request: { op: string; cursor?: string } };
    return new Response(JSON.stringify(await answer(envelope.request)), { status: 200 });
  });
}

function cursorFor(seed: string): string {
  return `${seed.repeat(20)}.${"A".repeat(43)}`;
}

function item(id: string, sku: string, qtyOnHand: number) {
  return { id, name: `Item ${id}`, fullName: `Item ${id}`, sku, type: "Inventory", active: true, trackQtyOnHand: true, qtyOnHand };
}

function worstSkuRows() {
  return Array.from({ length: 1000 }, (_, index) => ({
    id: `k${String(index).padStart(31, "0")}`,
    sku: `SKU-${index}`.padEnd(100, "é"),
    title: "名".repeat(197),
    status: "archived" as const,
    qboItemId: "9".repeat(20),
  }));
}

function worstItems() {
  const items = [];
  let bytes = 2;
  for (let index = 0; index < 1000; index += 1) {
    const next = {
      id: String(index + 1),
      name: "名".repeat(100),
      fullName: `${"部".repeat(100)}:${"名".repeat(100)}`,
      sku: "S".repeat(100),
      type: "Inventory",
      active: true,
      trackQtyOnHand: true,
      qtyOnHand: -1234567.125,
    };
    bytes += new TextEncoder().encode(JSON.stringify(next)).byteLength + 1;
    if (bytes > READ_PAGE_BYTE_BUDGET) break;
    items.push(next);
  }
  return items;
}
