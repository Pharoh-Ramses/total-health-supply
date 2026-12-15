import { convexTest, type TestConvex } from "convex-test";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { STOREFRONT_COMMANDS, WMS_COMMANDS } from "../commands";
import { registered } from "../testing";
import { internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
const actor = { userId: "user_staff", orgId: "org_admin" };

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("WMS_COMMAND_BEARER", "wms-secret-value");
  vi.stubEnv("STOREFRONT_COMMAND_BEARER", "storefront-secret-value");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

test("every command routes to an internal mutation, and every staff command records its actor", async () => {
  const functions = await registered(modules);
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
    { command: "stock.setCount", actor, args: { skuId: body.result.skuId, expectedMovementId: null, onHand: 3, reason: "first count" } },
    "wms-secret-value",
  );
  expect(counted.status).toBe(200);
  const movement = await t.run(async (ctx) => ctx.db.query("inventoryMovements").withIndex("by_sku", (q) => q.eq("skuId", body.result.skuId)).first());
  expect(movement?.actorId).toBe("user_staff");

  const refused = await command(
    t,
    "/wms/command",
    { command: "stock.setCount", actor, args: { skuId: body.result.skuId, expectedMovementId: movement!._id, onHand: 1, reason: "" } },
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

test("the license commands refuse a shopper's secret, and record the route's actor over a forged one", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.demo, {});
  const clientId = await t.run(async (ctx) =>
    ctx.db.insert("clients", { slug: "acme", name: "Acme", status: "active", listsOtc: true, listsProviderOnly: false, hideSupplierIdentity: false }),
  );
  const forged = { userId: "forged", orgId: "x" };
  const stamp = async () => (await t.run(async (ctx) => (await ctx.db.get(clientId))!.licenses?.[0]?.review.at)) ?? 0;
  const commands = [
    { command: "client.license.verify", args: { clientId, state: "TX", number: "D-1", expiresOn: "2099-01-01", reviewedAt: null, actor: forged } },
    { command: "client.license.revoke", args: { clientId, state: "TX", reason: "Suspended", reviewedAt: 0, actor: forged } },
    { command: "client.license.decline", args: { clientId, state: "TX", reason: "No", reviewedAt: 0, actor: forged } },
  ];
  for (const body of commands) {
    expect((await command(t, "/wms/command", { ...body, actor }, "storefront-secret-value")).status, body.command).toBe(401);
    expect((await command(t, "/wms/command", { ...body, actor })).status, body.command).toBe(401);
  }
  expect(await t.run(async (ctx) => (await ctx.db.get(clientId))!.licenses ?? null)).toBeNull();

  expect((await command(t, "/wms/command", { ...commands[0], actor }, "wms-secret-value")).status).toBe(200);
  expect(await t.run(async (ctx) => (await ctx.db.get(clientId))!.licenses![0].review.by)).toBe("user_staff");
  const revoke = { ...commands[1], args: { ...commands[1].args, reviewedAt: await stamp() } };
  expect((await command(t, "/wms/command", { ...revoke, actor }, "wms-secret-value")).status).toBe(200);
  expect(await t.run(async (ctx) => (await ctx.db.get(clientId))!.licenses![0].review)).toMatchObject({ status: "revoked", by: "user_staff" });
  const decline = { ...commands[2], args: { ...commands[2].args, reviewedAt: await stamp() } };
  const declined = await command(t, "/wms/command", { ...decline, actor }, "wms-secret-value");
  expect(declined.status).toBe(422);
  expect(await declined.json()).toMatchObject({ ok: false, error: { code: "not_requested" } });
});
