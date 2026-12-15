import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { IntuitApp } from "./lib/qbo/intuit";
import type { RealmId } from "./lib/qbo/protocol";
import { vaultFor } from "./lib/qbo/vault";
import schema from "./schema";
import { STAFF } from "../testing";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
const actor = { userId: "user_staff", orgId: "org_admin" };
const CLIENT_ID = "test-client";
const CLIENT_SECRET = "test-secret";
const REALM = "9341455647242712";
type Tester = TestConvex<typeof schema>;

const posts: Array<{ url: URL; body: string }> = [];
const replies: Array<() => Response> = [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-09T12:00:00Z"));
  vi.stubEnv("INTUIT_DEV_CLIENT_ID", CLIENT_ID);
  vi.stubEnv("INTUIT_DEV_CLIENT_SECRET", CLIENT_SECRET);
  posts.length = 0;
  replies.length = 0;
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    const url = new URL(input);
    if (!url.pathname.endsWith("/inventoryadjustment"))
      throw new Error(`unexpected call ${url.pathname}`);
    posts.push({ url, body: String(init.body) });
    const next = replies.shift();
    if (!next) throw new Error("unexpected QuickBooks post");
    return next();
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function connect(t: Tester, realmId = REALM) {
  const sealed = await vaultFor(IntuitApp.from(CLIENT_ID, CLIENT_SECRET)).seal(
    { accessToken: "access", refreshToken: "refresh" },
    { orgId: actor.orgId, realmId: realmId as RealmId, environment: "sandbox" },
  );
  await t.mutation(internal.qboConnection.storeGrant, {
    orgId: actor.orgId,
    userId: actor.userId,
    environment: "sandbox",
    realmId,
    tokens: {
      sealed,
      accessExpiresAt: Date.now() + 4 * 3_600_000,
      refreshExpiresAt: Date.now() + 86_400_000,
    },
  });
}

async function seeded(): Promise<Tester> {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  await t.mutation(internal.seed.demo, {});
  await t.mutation(internal.migrations.finishBackfill, { dryRun: false });
  return t;
}

async function skuIdOf(t: Tester, sku: string): Promise<Id<"skus">> {
  const row = await t.run(async (ctx) =>
    ctx.db
      .query("skus")
      .withIndex("by_sku", (q) => q.eq("sku", sku))
      .unique(),
  );
  if (!row) throw new Error(`no sku ${sku}`);
  return row._id;
}

async function receive(t: Tester, reference: string, quantity = 5) {
  return await t.mutation(internal.inventory.postReceipt, {
    actor,
    reference,
    lines: [{ sku: "GAU-4X4-100", quantity }],
  });
}

async function onlyJob(t: Tester) {
  const rows = await t.run(async (ctx) =>
    ctx.db.query("qboStockJobs").collect(),
  );
  expect(rows).toHaveLength(1);
  const job = rows[0];
  if (!job) throw new Error("no job");
  return job;
}

async function configure(t: Tester, receipt: "post" | "skip" = "post") {
  await t.mutation(internal.qboStock.configurePolicy, {
    actor,
    adjustAccountId: "88",
    adjustAccountName: "Inventory Shrinkage",
    receipt,
    manual: "post",
    dispatch: "post",
  });
}

function intuitReply(status: number, body: unknown): () => Response {
  return () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
}

test("with no posting policy a delivery still lands in stock and its QuickBooks job waits blocked with zero requests", async () => {
  const t = await seeded();
  expect((await t.query(api.overview.totals, {})).setup.qboConnected).toBe(false);
  await connect(t);
  const before = await t.query(api.inventory.stockForSku, {
    skuId: await skuIdOf(t, "GAU-4X4-100"),
  });
  await receive(t, "PO-1");
  const after = await t.query(api.inventory.stockForSku, {
    skuId: await skuIdOf(t, "GAU-4X4-100"),
  });
  expect(after?.onHand).toBe((before?.onHand ?? 0) + 5);
  const job = await onlyJob(t);
  expect(job.state).toEqual({
    kind: "blocked",
    reason: "posting_unconfigured",
  });
  await t.action(internal.qboStock.deliver, { jobId: job._id });
  expect(posts).toHaveLength(0);
  const totals = await t.query(api.overview.totals, {});
  expect(
    totals.totals.kind === "counted" && totals.totals.counts.qbo.blocked,
  ).toBe(1);
  expect(totals.setup.qboPosting).toEqual({ kind: "unconfigured" });
  expect(totals.setup.qboConnected).toBe(true);

  await configure(t);
  expect((await onlyJob(t)).state.kind).toBe("blocked");
  expect(
    await t.mutation(internal.qboStock.releaseBlocked, { actor }),
  ).toMatchObject({ released: 1 });
  await t.action(internal.qboStock.deliver, { jobId: job._id });
  expect((await onlyJob(t)).state).toMatchObject({
    kind: "blocked",
    reason: "item_unmapped",
    detail: "GAU-4X4-100",
  });
  expect(posts).toHaveLength(0);
});

test("ambiguous answers resend the same request id and bytes, and the third goes to review instead of a fresh id", async () => {
  const t = await seeded();
  await connect(t);
  await configure(t);
  await t.mutation(internal.skus.editProduct, {
    actor,
    skuId: await skuIdOf(t, "GAU-4X4-100"),
    changes: { qboItemId: "301" },
  });
  await receive(t, "PO-2", 7);
  const job = await onlyJob(t);
  replies.push(
    intuitReply(503, {}),
    () => {
      throw new DOMException("timed out", "TimeoutError");
    },
    intuitReply(500, {}),
  );
  for (let round = 0; round < 3; round += 1)
    await t.action(internal.qboStock.deliver, { jobId: job._id });

  expect(posts).toHaveLength(3);
  const ids = posts.map((post) => post.url.searchParams.get("requestid"));
  expect(new Set(ids).size).toBe(1);
  expect(ids[0]).toBe(`ths-${job._id}`);
  expect(new Set(posts.map((post) => post.body)).size).toBe(1);
  expect(posts[0]?.url.pathname).toBe(
    `/v3/company/${REALM}/inventoryadjustment`,
  );
  expect(posts[0]?.url.origin).toBe(
    "https://sandbox-quickbooks.api.intuit.com",
  );
  expect(JSON.parse(posts[0]?.body ?? "{}")).toEqual({
    TxnDate: "2026-11-09",
    DocNumber: `W-${job._id.slice(-19)}`,
    PrivateNote: "THS WMS delivery PO-2",
    AdjustAccountRef: { value: "88" },
    Line: [
      {
        DetailType: "ItemAdjustmentLineDetail",
        ItemAdjustmentLineDetail: { ItemRef: { value: "301" }, QtyDiff: 7 },
      },
    ],
  });
  expect((await onlyJob(t)).state.kind).toBe("review");
  await t.action(internal.qboStock.deliver, { jobId: job._id });
  expect(posts).toHaveLength(3);

  await t.mutation(internal.qboStock.resolveJob, {
    actor,
    jobId: job._id,
    resolution: { kind: "found", qboTxnId: "4412" },
  });
  expect((await onlyJob(t)).state).toMatchObject({
    kind: "posted",
    qboTxnId: "4412",
  });
});

test("an hour without a clear answer goes to review even before three sends", async () => {
  const t = await seeded();
  await connect(t);
  await configure(t);
  await t.mutation(internal.skus.editProduct, {
    actor,
    skuId: await skuIdOf(t, "GAU-4X4-100"),
    changes: { qboItemId: "301" },
  });
  await receive(t, "PO-3");
  const job = await onlyJob(t);
  replies.push(intuitReply(502, {}), intuitReply(502, {}));
  await t.action(internal.qboStock.deliver, { jobId: job._id });
  expect((await onlyJob(t)).state.kind).toBe("unknown");
  vi.setSystemTime(Date.now() + 61 * 60_000);
  await t.action(internal.qboStock.deliver, { jobId: job._id });
  expect((await onlyJob(t)).state.kind).toBe("review");
  expect(posts).toHaveLength(1);
});

test("a definite rejection stops, and only a staff resend mints a new request id", async () => {
  const t = await seeded();
  await connect(t);
  await configure(t);
  await t.mutation(internal.skus.editProduct, {
    actor,
    skuId: await skuIdOf(t, "GAU-4X4-100"),
    changes: { qboItemId: "301" },
  });
  await receive(t, "PO-4");
  const job = await onlyJob(t);
  replies.push(
    intuitReply(400, {
      Fault: { Error: [{ code: "6000", Message: "Closed books" }] },
    }),
  );
  await t.action(internal.qboStock.deliver, { jobId: job._id });
  expect((await onlyJob(t)).state).toMatchObject({
    kind: "rejected",
    fault: "QuickBooks 400 6000",
  });
  await t.action(internal.qboStock.deliver, { jobId: job._id });
  expect(posts).toHaveLength(1);

  await t.mutation(internal.qboStock.resolveJob, {
    actor,
    jobId: job._id,
    resolution: { kind: "resend" },
  });
  replies.push(intuitReply(200, { InventoryAdjustment: { Id: "990" } }));
  await t.action(internal.qboStock.deliver, { jobId: job._id });
  expect(posts.map((post) => post.url.searchParams.get("requestid"))).toEqual([
    `ths-${job._id}`,
    `ths-${job._id}-r1`,
  ]);
  expect((await onlyJob(t)).state).toMatchObject({
    kind: "posted",
    qboTxnId: "990",
  });
});

test("a job built for one company never posts after QuickBooks is reconnected to another", async () => {
  const t = await seeded();
  await connect(t);
  await configure(t);
  await t.mutation(internal.skus.editProduct, {
    actor,
    skuId: await skuIdOf(t, "GAU-4X4-100"),
    changes: { qboItemId: "301" },
  });
  await receive(t, "PO-5");
  await connect(t, "1111111111");
  const job = await onlyJob(t);
  await t.action(internal.qboStock.deliver, { jobId: job._id });
  expect((await onlyJob(t)).state).toEqual({
    kind: "blocked",
    reason: "company_changed",
  });
  expect(posts).toHaveLength(0);
});

test("a skipped source kind records no job, and a count change posts its signed difference", async () => {
  const t = await seeded();
  await connect(t);
  await configure(t, "skip");
  await receive(t, "PO-6");
  expect(
    await t.run(async (ctx) => ctx.db.query("qboStockJobs").collect()),
  ).toHaveLength(0);
  const skuId = await skuIdOf(t, "GAU-4X4-100");
  const before = await t.query(api.inventory.stockForSku, { skuId });
  await t.mutation(internal.inventory.setCount, {
    actor,
    skuId,
    expectedMovementId: before!.lastPhysicalMovementId,
    onHand: (before?.onHand ?? 0) - 4,
    reason: "damaged",
  });
  expect((await onlyJob(t)).lines).toEqual([{ skuId, qtyDiff: -4 }]);
});

test.each(["expired leases", "one-hour delay"])(
  "%s cannot bypass the QuickBooks ambiguity limit",
  async (scenario) => {
    const t = await seeded();
    await connect(t);
    await configure(t);
    await t.mutation(internal.skus.editProduct, {
      actor,
      skuId: await skuIdOf(t, "GAU-4X4-100"),
      changes: { qboItemId: "301" },
    });
    await receive(t, "LEASE-LIMIT");
    const job = await onlyJob(t);
    const attempts = scenario === "expired leases" ? 3 : 1;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      expect(
        await t.mutation(internal.qboStock.claim, { jobId: job._id }),
      ).toMatchObject({ kind: "send" });
      vi.setSystemTime(
        Date.now() + (scenario === "expired leases" ? 61_000 : 3_600_001),
      );
    }
    expect(
      await t.mutation(internal.qboStock.claim, { jobId: job._id }),
    ).toMatchObject({ kind: "skip", reason: "review" });
    expect((await onlyJob(t)).state.kind).toBe("review");
    expect(posts).toHaveLength(0);
  },
);

test("an item ID confirmed for a different QuickBooks company cannot be posted", async () => {
  const t = await seeded();
  await connect(t);
  await configure(t);
  await t.mutation(internal.skus.editProduct, {
    actor,
    skuId: await skuIdOf(t, "GAU-4X4-100"),
    changes: { qboItemId: "301" },
  });
  await connect(t, "9999999999999999");
  await configure(t);
  await receive(t, "OTHER-COMPANY");
  const job = await onlyJob(t);
  await t.action(internal.qboStock.deliver, { jobId: job._id });
  expect((await onlyJob(t)).state).toMatchObject({
    kind: "blocked",
    reason: "item_unmapped",
  });
  expect(posts).toHaveLength(0);
});
