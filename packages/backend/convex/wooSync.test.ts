import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { api, internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
const actor = { userId: "user_staff", orgId: "org_admin" };
const STORE = "https://shop.example";
type Tester = TestConvex<typeof schema>;

type WooProduct = Record<string, unknown>;
let live: WooProduct[] = [];
let trash: WooProduct[] = [];
let variations: Record<number, WooProduct[]> = {};
let status = 200;
const requested: URL[] = [];

function product(id: number, sku: string, name: string, price: string, extra: WooProduct = {}): WooProduct {
  return {
    id,
    sku,
    name,
    slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    type: "simple",
    status: "publish",
    catalog_visibility: "visible",
    price,
    regular_price: price,
    images: [],
    categories: [],
    brands: [],
    description: `<p>${name}</p>`,
    short_description: "",
    variations: [],
    ...extra,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-09T12:00:00Z"));
  vi.stubEnv("WOO_STORE_URL", STORE);
  vi.stubEnv("WOO_CONSUMER_KEY", "ck_test");
  vi.stubEnv("WOO_CONSUMER_SECRET", "cs_test");
  live = [];
  trash = [];
  variations = {};
  status = 200;
  requested.length = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = new URL(String(input));
    requested.push(url);
    if (status !== 200) return new Response("{}", { status });
    const page = Number(url.searchParams.get("page") ?? "1");
    const variationMatch = /\/products\/(\d+)\/variations$/.exec(url.pathname);
    const rows = variationMatch
      ? (variations[Number(variationMatch[1])] ?? [])
      : url.searchParams.get("status") === "trash"
        ? trash
        : live;
    const slice = rows.slice((page - 1) * 100, page * 100);
    return new Response(JSON.stringify(slice), {
      headers: { "content-type": "application/json", "x-wp-totalpages": String(Math.max(1, Math.ceil(rows.length / 100))) },
    });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

async function seeded(): Promise<Tester> {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.demo, {});
  await t.run(async (ctx) => {
    const base = { distributionClass: "otc" as const, status: "active" as const, wooCategoryIds: [] };
    await ctx.db.insert("skus", { ...base, sku: "A-1", title: "Old title", slug: "a-1", imageUrl: "https://mirror.example/a-1.jpg", wooCommerceId: 10, wooRetailPrice: 5, mergedWooCommerceIds: [10] });
    await ctx.db.insert("skus", { ...base, sku: "B-1", title: "Staff title", slug: "b-1", wooCommerceId: 20, wooRetailPrice: 5, mergedWooCommerceIds: [20], updatedAt: 1 });
    await ctx.db.insert("skus", { ...base, sku: "C-1", title: "Gone soon", slug: "c-1", wooCommerceId: 30, wooRetailPrice: 5, mergedWooCommerceIds: [30] });
    await ctx.db.insert("skus", { ...base, sku: "E-1", title: "Back on Woo", slug: "e-1", wooCommerceId: 90, wooRetailPrice: 5, mergedWooCommerceIds: [90], wooListed: false });
    await ctx.db.insert("skus", { ...base, sku: "RX-1", title: "Lidocaine", slug: "rx-1", wooCommerceId: 100, wooRetailPrice: 5, mergedWooCommerceIds: [100] });
    await ctx.db.insert("skus", { ...base, sku: "D-1", title: "Merged", slug: "d-1", wooCommerceId: 40, wooRetailPrice: 5, mergedWooCommerceIds: [40, 41] });
  });
  return t;
}

async function sku(t: Tester, code: string) {
  return await t.run(async (ctx) => ctx.db.query("skus").withIndex("by_sku", (q) => q.eq("sku", code)).unique());
}

async function run(t: Tester, mode: "full" | "changes") {
  const started = await t.mutation(internal.syncs.requestWoo, { actor, mode });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  return { started, status: (await t.query(api.syncs.status, {})).woo };
}

function catalog() {
  live = [
    product(10, "A-1", "New title", "12.50", { images: [{ src: "https://shop.example/wp/a-1.jpg" }] }),
    product(20, "B-1", "Woo title", "9"),
    product(41, "D-1", "Merged", "5"),
    product(100, "RX-1", "Lidocaine", "5", { categories: [{ id: 7, name: "Prescription", slug: "prescription" }] }),
    product(50, "NEW 1", "New product", "3", { images: [{ src: "https://shop.example/wp/new-1.jpg" }] }),
    product(60, "A-1", "Different product", "4"),
    product(70, "VAR", "Var", "1", { type: "variable", variations: [71, 72] }),
    product(80, "H-1", "Hidden", "2", { catalog_visibility: "hidden" }),
    product(90, "E-1", "Back on Woo", "5"),
  ];
  variations = {
    70: [
      { id: 71, sku: "VAR-EA", name: "Each", price: "1", regular_price: "1", image: null },
      { id: 72, sku: "VAR-BX", name: "Box", price: "10", regular_price: "10", image: null },
    ],
  };
  trash = [product(30, "C-1", "Gone soon", "5", { status: "trash" })];
}

test("a full run creates new products, follows Woo on untouched ones, keeps staff copy, and marks trashed ones", async () => {
  const t = await seeded();
  catalog();

  const { started, status: synced } = await run(t, "full");
  expect(started).toEqual({ kind: "started", mode: "full" });
  expect(synced.run).toBeNull();
  expect(synced.last).toMatchObject({ outcome: "ok", mode: "full", created: 4, updated: 5 });
  expect(await sku(t, "RX-1")).toMatchObject({ distributionClass: "provider_only" });
  expect(await sku(t, "E-1")).toMatchObject({ wooListed: true });
  expect((await sku(t, "D-1"))?.wooListed).toBeUndefined();

  expect(await sku(t, "A-1")).toMatchObject({ title: "New title", wooRetailPrice: 12.5, imageUrl: "https://mirror.example/a-1.jpg" });
  expect(await sku(t, "B-1")).toMatchObject({ title: "Staff title", wooRetailPrice: 9 });
  expect(await sku(t, "C-1")).toMatchObject({ wooListed: false, status: "active" });
  expect(await sku(t, "D-1")).toMatchObject({ mergedWooCommerceIds: [40, 41] });
  expect(await sku(t, "A-1__60")).toMatchObject({ title: "Different product", wooCommerceId: 60 });
  expect(await sku(t, "VAR-EA")).toMatchObject({ title: "Var – Each", wooRetailPrice: 1 });
  expect(await sku(t, "VAR-BX")).toMatchObject({ title: "Var – Box", wooRetailPrice: 10 });
  expect(await sku(t, "H-1")).toBeNull();

  const created = await sku(t, "NEW 1");
  expect(created).toMatchObject({ title: "New product", status: "active", wooCommerceId: 50, wooListed: true, imageUrl: "https://shop.example/wp/new-1.jpg" });
  const listing = await t.run(async (ctx) =>
    ctx.db.query("storefrontListings").withIndex("by_sku", (q) => q.eq("skuId", created!._id)).unique(),
  );
  expect(listing).toMatchObject({ active: false, retailPrice: 3 });

  const again = await run(t, "full");
  expect(again.status.last).toMatchObject({ outcome: "ok", created: 0, updated: 0 });
});

test("a changes run asks Woo only for products modified since the last success", async () => {
  const t = await seeded();
  catalog();
  await run(t, "full");
  vi.setSystemTime(new Date("2026-11-09T12:15:00Z"));
  requested.length = 0;
  live = [product(50, "NEW 1", "Renamed product", "3")];

  const { started, status: synced } = await run(t, "changes");
  expect(started).toEqual({ kind: "started", mode: "changes" });
  expect(synced.last).toMatchObject({ outcome: "ok", mode: "changes", updated: 1 });
  const productPages = requested.filter((url) => url.pathname.endsWith("/products"));
  expect(productPages.map((url) => url.searchParams.get("modified_after"))).toEqual(["2026-11-09T11:50:00", "2026-11-09T11:50:00"]);
  expect(await sku(t, "NEW 1")).toMatchObject({ title: "Renamed product" });
});

test("a first changes run reads everything, and a live run blocks a second start", async () => {
  const t = await seeded();
  catalog();
  expect(await t.mutation(internal.syncs.requestWoo, { actor, mode: "changes" })).toEqual({ kind: "started", mode: "full" });
  expect(await t.mutation(internal.syncs.requestWoo, { actor, mode: "full" })).toEqual({ kind: "running", mode: "full" });
});

test("a rejected key fails the run with a reason and frees the next one", async () => {
  const t = await seeded();
  status = 401;
  const { status: synced } = await run(t, "full");
  expect(synced.run).toBeNull();
  expect(synced.last?.outcome).toBe("failed");
  expect(synced.last?.message).toContain("WOO_CONSUMER_KEY");
  expect(await sku(t, "A-1")).toMatchObject({ title: "Old title" });
  expect(await t.mutation(internal.syncs.requestWoo, { actor, mode: "full" })).toMatchObject({ kind: "started" });
});

test("scheduled runs start only where SCHEDULED_SYNC is on", async () => {
  const t = await seeded();
  catalog();
  await t.mutation(internal.syncs.scheduled, { source: "woo", mode: "full" });
  expect((await t.query(api.syncs.status, {})).woo).toEqual({ run: null, stale: false, last: null });
  vi.stubEnv("SCHEDULED_SYNC", "on");
  await t.mutation(internal.syncs.scheduled, { source: "woo", mode: "full" });
  expect((await t.query(api.syncs.status, {})).woo.run).toMatchObject({ mode: "full" });
});

test("a live duplicate relists a merged SKU whose first Woo product was trashed", async () => {
  const t = await seeded();
  live = [product(41, "D-1", "Merged", "5")];
  trash = [product(40, "D-1", "Merged", "5", { status: "trash" })];
  await run(t, "full");
  expect(await sku(t, "D-1")).toMatchObject({ wooListed: false });
  live = [product(41, "D-1", "Merged", "5")];
  trash = [];
  await run(t, "full");
  expect(await sku(t, "D-1")).toMatchObject({ wooListed: true });
});

test("a run that stops responding is recorded as failed when the next run replaces it", async () => {
  const t = await seeded();
  catalog();
  await t.mutation(internal.syncs.requestWoo, { actor, mode: "full" });
  vi.setSystemTime(new Date("2026-11-09T12:20:00Z"));
  expect((await t.query(api.syncs.status, {})).woo.stale).toBe(true);

  expect(await t.mutation(internal.syncs.requestWoo, { actor, mode: "full" })).toMatchObject({ kind: "started" });
  const status = (await t.query(api.syncs.status, {})).woo;
  expect(status.stale).toBe(false);
  expect(status.last).toMatchObject({ outcome: "failed", message: "Stopped without finishing. A new run replaced it." });
});

test("a page that cannot be saved fails the run instead of leaving it running", async () => {
  const t = await seeded();
  await t.run(async (ctx) => {
    await ctx.db.insert("categories", { slug: "dup", title: "Dup", isRoot: true, wooCommerceId: 2000, productCount: 0 });
    await ctx.db.insert("categories", { slug: "dup", title: "Dup again", isRoot: true, productCount: 0 });
  });
  live = [product(110, "BAD 1", "Bad", "5", { categories: [{ id: 2000, name: "Dup", slug: "dup" }] })];

  const { status: synced } = await run(t, "full");
  expect(synced.run).toBeNull();
  expect(synced.last?.outcome).toBe("failed");
  expect(synced.last?.message).toContain("Saving page 1 failed");
  expect(await sku(t, "BAD 1")).toBeNull();
});
