import { convexTest, type TestConvex } from "convex-test";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { STOREFRONT_COMMANDS, WMS_COMMANDS } from "../commands";
import { internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
const actor = { userId: "user_staff", orgId: "org_admin" };

/**
 * Public writers this change did not touch. Shopper account writes and the
 * /manage merchandising screens stay public until storefront auth lands.
 */
const BASELINE_PUBLIC_WRITERS = new Set([
  "commerce:ensureCustomer",
  "commerce:saveAddresses",
  "storefronts:upsert",
  "storefronts:upsertListing",
  "promotions:upsert",
  "promotions:setEnabled",
]);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("WMS_COMMAND_BEARER", "wms-secret-value");
  vi.stubEnv("STOREFRONT_COMMAND_BEARER", "storefront-secret-value");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

type Registered = { isPublic?: boolean; isInternal?: boolean; isMutation?: boolean; isAction?: boolean; isQuery?: boolean; exportArgs?: () => string };

async function registered(): Promise<Map<string, Registered>> {
  const found = new Map<string, Registered>();
  for (const [file, load] of Object.entries(modules)) {
    if (file.includes("_generated") || /\.test\.ts$/.test(file) || file.endsWith("schema.ts")) continue;
    const loaded = (await (load as () => Promise<unknown>)()) as Record<string, unknown>;
    const name = file.replace(/^\.\//, "").replace(/\.ts$/, "");
    for (const [key, value] of Object.entries(loaded)) {
      if (typeof value !== "function" && (typeof value !== "object" || value === null)) continue;
      const fn = value as Registered;
      if (fn.isMutation || fn.isAction || fn.isQuery) found.set(`${name}:${key}`, fn);
    }
  }
  return found;
}

test("every public mutation or action is on the reviewed baseline list", async () => {
  const writers = [...(await registered())]
    .filter(([, fn]) => fn.isPublic && (fn.isMutation || fn.isAction))
    .map(([name]) => name)
    .sort();
  expect(writers).toEqual([...BASELINE_PUBLIC_WRITERS].sort());
});

test("every command routes to an internal mutation, and every staff command records its actor", async () => {
  const functions = await registered();
  for (const [registry, needsActor] of [
    [WMS_COMMANDS, true],
    [STOREFRONT_COMMANDS, false],
  ] as const) {
    for (const reference of Object.values(registry)) {
      const name = getFunctionName(reference);
      const fn = functions.get(name);
      expect(fn?.isInternal, name).toBe(true);
      expect(fn?.isMutation, name).toBe(true);
      const args = JSON.parse(fn?.exportArgs?.() ?? "{}");
      expect(Boolean(args.value?.actor), name).toBe(needsActor);
    }
  }
});

async function command(t: TestConvex<typeof schema>, path: string, body: unknown, bearer?: string) {
  return await t.fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
    body: JSON.stringify(body),
  });
}

test("the command routes fail closed without the matching server secret", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.demo, {});
  const create = { command: "product.create", actor, args: { sku: "NEW-1", title: "New", distributionClass: "otc" } };
  expect((await command(t, "/wms/command", create)).status).toBe(401);
  expect((await command(t, "/wms/command", create, "wrong")).status).toBe(401);
  expect((await command(t, "/wms/command", create, "storefront-secret-value")).status).toBe(401);
  vi.stubEnv("WMS_COMMAND_BEARER", "");
  expect((await command(t, "/wms/command", create, "")).status).toBe(401);
  expect((await command(t, "/wms/command", create, "wms-secret-value")).status).toBe(401);
  const rows = await t.run(async (ctx) => ctx.db.query("skus").withIndex("by_sku", (q) => q.eq("sku", "NEW-1")).unique());
  expect(rows).toBeNull();
});

test("a staff command runs with the WMS actor, refusals come back with their code, and unknown names are not found", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.demo, {});
  const created = await command(
    t,
    "/wms/command",
    { command: "product.create", actor, args: { sku: "NEW-2", title: "New", distributionClass: "otc", actor: { userId: "forged", orgId: "x" } } },
    "wms-secret-value",
  );
  expect(created.status).toBe(200);
  const body = await created.json();
  expect(body).toMatchObject({ ok: true, result: { kind: "created" } });

  const counted = await command(
    t,
    "/wms/command",
    { command: "stock.setCount", actor, args: { skuId: body.result.skuId, onHand: 3, reason: "first count" } },
    "wms-secret-value",
  );
  expect(counted.status).toBe(200);
  const movement = await t.run(async (ctx) => ctx.db.query("inventoryMovements").withIndex("by_sku", (q) => q.eq("skuId", body.result.skuId)).first());
  expect(movement?.actorId).toBe("user_staff");

  const refused = await command(
    t,
    "/wms/command",
    { command: "stock.setCount", actor, args: { skuId: body.result.skuId, onHand: 1, reason: "" } },
    "wms-secret-value",
  );
  expect(refused.status).toBe(422);
  expect(await refused.json()).toMatchObject({ ok: false, error: { code: "note_required" } });
  expect((await command(t, "/wms/command", { command: "seed.demo", actor, args: {} }, "wms-secret-value")).status).toBe(404);
  expect((await command(t, "/wms/command", { command: "product.create", args: {} }, "wms-secret-value")).status).toBe(400);
});

test("the storefront route accepts checkout with its own secret and refuses the WMS secret", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.demo, {});
  const address = { firstName: "Ada", lastName: "Buyer", address1: "1 Main St", city: "Irvine", state: "CA", postcode: "92618", country: "US" };
  const accept = {
    command: "checkout.accept",
    args: {
      clerkUserId: "buyer_1",
      email: "ada@example.com",
      squarePaymentId: "pay_route",
      paymentStatus: "COMPLETED",
      total: 12.85,
      environment: "sandbox",
      billing: address,
      shipping: address,
      lineItems: [{ sku: "GLV-NIT-300", title: "Gloves", slug: "gloves", quantity: 1, unitPrice: 12.85, lineTotal: 12.85, purchaseType: "one_time" }],
    },
  };
  expect((await command(t, "/storefront/command", accept, "wms-secret-value")).status).toBe(401);
  const accepted = await command(t, "/storefront/command", accept, "storefront-secret-value");
  expect(accepted.status).toBe(200);
  expect(await accepted.json()).toMatchObject({ ok: true, result: { fulfillment: { kind: "accepted" } } });
});
