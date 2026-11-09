import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";

import { internal } from "./_generated/api";
import { canonicalQuantity, parseIntake } from "./intakePayload";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
const bearer = "fixture-bearer";
const rateKey = "ab".repeat(32);
const now = 1_700_000_000_000;

const contact = {
  kind: "contact",
  name: "Ada Lovelace",
  email: "Ada@Example.com",
  message: "Need a standing order.",
  phone: "(657) 495-3625",
  subject: "Standing order",
} as const;

const quote = {
  kind: "quote",
  organization: "Urgent Care North",
  name: "Grace Hopper",
  email: "grace@example.com",
  phone: "6574953625",
  practiceContext: "urgent care",
  productContext: "nitrile gloves",
  message: "Please price these lines.",
  lines: [
    { label: "Nitrile gloves", quantity: "1.50", unit: "box" },
    { label: "Masks", quantity: "2", unit: "case" },
  ],
} as const;

afterEach(() => {
  delete process.env.INTAKE_BEARER;
  delete process.env.SENDGRID_API_KEY;
  delete process.env.INTAKE_LIMIT_FIXTURE;
  delete process.env.INTAKE_HOURLY_LIMIT;
  delete process.env.INTAKE_CAPACITY;
  delete process.env.INTAKE_MAX_BUCKETS;
  vi.useRealTimers();
});

test("canonical quantity keeps a positive decimal and rejects invalid values", () => {
  expect(canonicalQuantity("1.50")).toBe("1.5");
  expect(canonicalQuantity("1000000")).toBe("1000000");
  expect(canonicalQuantity("1000000.0000")).toBe("1000000");
  expect(canonicalQuantity("0.0001")).toBe("0.0001");
  expect(canonicalQuantity("0")).toBeNull();
  expect(canonicalQuantity("01.20")).toBeNull();
  expect(canonicalQuantity("1.23456")).toBeNull();
  expect(canonicalQuantity("1000000.0001")).toBeNull();
  expect(canonicalQuantity("-1")).toBeNull();
  expect(canonicalQuantity("1e2")).toBeNull();
});

test("parse rejects commerce fields and normalizes both intake kinds", () => {
  const parsedContact = parseIntake(contact);
  expect(parsedContact.ok).toBe(true);
  if (!parsedContact.ok) return;
  expect(parsedContact.intake.kind).toBe("contact");
  if (parsedContact.intake.kind !== "contact") return;
  expect(parsedContact.intake.email).toBe("ada@example.com");

  const parsedQuote = parseIntake(quote);
  expect(parsedQuote.ok).toBe(true);
  if (!parsedQuote.ok || parsedQuote.intake.kind !== "quote") return;
  expect(parsedQuote.intake.lines[0]?.quantity).toBe("1.5");
  expect(parsedQuote.intake.practiceContext).toBe("urgent care");

  expect(parseIntake({ ...contact, price: "12.85" }).ok).toBe(false);
  expect(parseIntake({ ...quote, wholesalePrice: 1 }).ok).toBe(false);
  expect(parseIntake({ ...contact, extra: "no" }).ok).toBe(false);
  expect(parseIntake({ ...contact, email: `${"a".repeat(250)}@b.co` }).ok).toBe(false);
});

test("unauthorized intake writes nothing", async () => {
  const t = convexTest(schema, modules);
  process.env.INTAKE_BEARER = bearer;
  const response = await t.fetch("/intake", {
    method: "POST",
    headers: { authorization: "Bearer wrong", "content-type": "application/json" },
    body: JSON.stringify(httpBody(contact, attempt(1))),
  });
  expect(response.status).toBe(401);
  await expectCounts(t, { requests: 0, buckets: 0, quota: 0 });
});

test("http accepts contact and quote, then replays without another row", async () => {
  const t = convexTest(schema, modules);
  process.env.INTAKE_BEARER = bearer;
  const contactResponse = await postIntake(t, contact, attempt(1));
  expect(contactResponse.status).toBe(200);
  const contactBody = await contactResponse.json();
  expect(contactBody.outcome).toBe("recorded");
  expect(contactBody.notice).toBe("unconfigured");

  const replay = await postIntake(t, contact, attempt(1));
  const replayBody = await replay.json();
  expect(replayBody).toEqual({
    outcome: "replay",
    receiptId: contactBody.receiptId,
    notice: contactBody.notice,
  });

  const quoteResponse = await postIntake(t, quote, attempt(2));
  expect(quoteResponse.status).toBe(200);
  await expectCounts(t, { requests: 2, buckets: 1, quota: 1 });
  const quota = await t.run(async (ctx) => ctx.db.query("intakeQuota").unique());
  expect(quota?.count).toBe(2);
});

test("same attempt with a different body conflicts and does not patch", async () => {
  const t = convexTest(schema, modules);
  const first = await t.mutation(internal.intake.accept, mutationArgs(contact, attempt(1)));
  expect(first.outcome).toBe("recorded");
  const changed = parseIntake({ ...contact, message: "A different message." });
  if (!changed.ok) throw new Error("quote fixture should parse");
  const second = await t.mutation(
    internal.intake.accept,
    mutationArgs(contact, attempt(1), { canonical: changed.canonical }),
  );
  expect(second.outcome).toBe("conflict");
  const rows = await t.run(async (ctx) => ctx.db.query("intakeRequests").collect());
  expect(rows).toHaveLength(1);
  expect(rows[0]?.canonical).toContain("Need a standing order.");
});

test("overlapping accepts leave one receipt", async () => {
  const t = convexTest(schema, modules);
  const args = mutationArgs(contact, attempt(3));
  const [first, second] = await Promise.all([
    t.mutation(internal.intake.accept, args),
    t.mutation(internal.intake.accept, args),
  ]);
  const outcomes = [first.outcome, second.outcome].sort();
  expect(outcomes).toEqual(["recorded", "replay"]);
  await expectCounts(t, { requests: 1, buckets: 1, quota: 1 });
});

test("hourly, capacity, and bucket caps use small fixtures and replays are free", async () => {
  const t = convexTest(schema, modules);
  const limits = { hourlyLimit: 1, capacity: 2, maxBuckets: 1 };
  const first = await t.mutation(
    internal.intake.accept,
    mutationArgs(contact, attempt(1), limits),
  );
  expect(first.outcome).toBe("recorded");
  const replay = await t.mutation(
    internal.intake.accept,
    mutationArgs(contact, attempt(1), limits),
  );
  expect(replay.outcome).toBe("replay");
  const hourly = await t.mutation(
    internal.intake.accept,
    mutationArgs(quote, attempt(2), limits),
  );
  expect(hourly.outcome).toBe("limited");
  const nextHour = await t.mutation(
    internal.intake.accept,
    mutationArgs(quote, attempt(2), { ...limits, now: now + 3_600_000 }),
  );
  expect(nextHour.outcome).toBe("recorded");
  const capacity = await t.mutation(
    internal.intake.accept,
    mutationArgs(contact, attempt(4), {
      ...limits,
      now: now + 7_200_000,
      canonical: canonicalOf({ ...contact, subject: "Later" }),
    }),
  );
  expect(capacity.outcome).toBe("limited");
  const otherBucket = await t.mutation(
    internal.intake.accept,
    mutationArgs(contact, attempt(5), {
      ...limits,
      rateKey: "cd".repeat(32),
      now: now + 7_200_000,
      canonical: canonicalOf({ ...contact, subject: "Other network" }),
    }),
  );
  expect(otherBucket.outcome).toBe("limited");
  const quota = await t.run(async (ctx) => ctx.db.query("intakeQuota").unique());
  expect(quota?.count).toBe(2);
});

test("a new rate key stops when the bucket table is already at its cap", async () => {
  const t = convexTest(schema, modules);
  const limits = { hourlyLimit: 8, capacity: 10, maxBuckets: 1 };
  const first = await t.mutation(
    internal.intake.accept,
    mutationArgs(contact, attempt(1), limits),
  );
  expect(first.outcome).toBe("recorded");
  const other = await t.mutation(
    internal.intake.accept,
    mutationArgs(contact, attempt(2), {
      ...limits,
      rateKey: "cd".repeat(32),
      canonical: canonicalOf({ ...contact, subject: "Other network" }),
    }),
  );
  expect(other.outcome).toBe("limited");
  const buckets = await t.run(async (ctx) => ctx.db.query("intakeBuckets").collect());
  expect(buckets).toHaveLength(1);
});

test("a new record schedules mail in the same mutation and an unconfigured record does not", async () => {
  vi.useFakeTimers();
  const t = convexTest(schema, modules);
  await t.mutation(
    internal.intake.accept,
    mutationArgs(contact, attempt(1), { providerConfigured: false }),
  );
  expect(await scheduled(t)).toHaveLength(0);

  await t.mutation(
    internal.intake.accept,
    mutationArgs(quote, attempt(2), { providerConfigured: true }),
  );
  const jobs = await scheduled(t);
  expect(jobs.map((job) => job.state.kind)).toEqual(["pending"]);
  const pending = await t.run(async (ctx) => ctx.db.query("intakeRequests").collect());
  expect(pending.find((row) => row.kind === "quote")?.notice).toBe("pending");
});

test("provider acceptance, rejection, and unknown are distinct and are not retried", async () => {
  vi.useFakeTimers();
  process.env.SENDGRID_API_KEY = "fixture-key";
  const calls: Array<{ url: string; status: number | "error" }> = [];
  const payloads: unknown[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    payloads.push(JSON.parse(String(init?.body)));
    const url = input instanceof Request ? input.url : String(input);
    const status = calls.length === 0 ? 202 : calls.length === 1 ? 400 : "error";
    calls.push({ url, status });
    if (status === "error") throw new Error("socket closed");
    return new Response("", { status });
  };

  try {
    const t = convexTest(schema, modules);
    const acceptedResult = await t.mutation(
      internal.intake.accept,
      mutationArgs(quote, attempt(1), { providerConfigured: true }),
    );
    expect(acceptedResult.outcome).toBe("recorded");
    if (acceptedResult.outcome !== "recorded") return;
    expect((await scheduled(t)).map((job) => job.state.kind)).toEqual(["pending"]);
    expect(calls).toEqual([]);
    await t.action(internal.intake.notify, { id: acceptedResult.receiptId });
    expect(calls).toEqual([{ url: "https://api.sendgrid.com/v3/mail/send", status: 202 }]);
    expect(payloads[0]).toMatchObject({ reply_to: { email: quote.email, name: quote.name } });
    expect(await noticeFor(t, acceptedResult.receiptId)).toBe("accepted");

    const rejectedResult = await t.mutation(
      internal.intake.accept,
      mutationArgs(quote, attempt(2), { providerConfigured: true }),
    );
    if (rejectedResult.outcome !== "recorded") throw new Error("expected a recorded quote");
    await t.action(internal.intake.notify, { id: rejectedResult.receiptId });
    expect(calls[1]).toEqual({ url: "https://api.sendgrid.com/v3/mail/send", status: 400 });
    expect(await noticeFor(t, rejectedResult.receiptId)).toBe("rejected");

    const unknownResult = await t.mutation(
      internal.intake.accept,
      mutationArgs(quote, attempt(3), { providerConfigured: true }),
    );
    if (unknownResult.outcome !== "recorded") throw new Error("expected a recorded quote");
    await t.action(internal.intake.notify, { id: unknownResult.receiptId });
    expect(await noticeFor(t, unknownResult.receiptId)).toBe("unknown");

    const beforeReplay = calls.length;
    const replay = await t.mutation(
      internal.intake.accept,
      mutationArgs(quote, attempt(1), { providerConfigured: true }),
    );
    expect(replay.outcome).toBe("replay");
    if (replay.outcome === "replay") expect(replay.notice).toBe("accepted");
    expect(calls).toHaveLength(beforeReplay);
  } finally {
    globalThis.fetch = original;
  }
});

test("staff recovery omits email from the recent list and intake does not change commerce", async () => {
  const t = convexTest(schema, modules);
  process.env.INTAKE_BEARER = bearer;
  const skuId = await t.run(async (ctx) =>
    ctx.db.insert("skus", {
      sku: "KEEP-1",
      title: "Kept sku",
      slug: "kept-sku",
      distributionClass: "otc",
      status: "active",
      qbOnHand: 4,
    }),
  );
  const response = await postIntake(t, contact, attempt(1));
  const recorded = await response.json();
  const recent = await t.fetch("/intake/recent", {
    method: "POST",
    headers: { authorization: `Bearer ${bearer}` },
  });
  const recentText = await recent.text();
  expect(recent.status).toBe(200);
  expect(recentText).not.toContain("ada@example.com");
  expect(recentText).not.toContain("Need a standing order.");
  expect(recentText).toContain("Standing order");

  const receipt = await t.fetch("/intake/receipt", {
    method: "POST",
    headers: {
      authorization: `Bearer ${bearer}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ receiptId: recorded.receiptId }),
  });
  const receiptText = await receipt.text();
  expect(receipt.status).toBe(200);
  expect(receiptText).toContain("ada@example.com");

  const denied = await t.fetch("/intake/recent", { method: "POST" });
  expect(denied.status).toBe(401);

  const sku = await t.run(async (ctx) => ctx.db.get(skuId));
  expect(sku).toMatchObject({ sku: "KEEP-1", qbOnHand: 4 });
  expect(await t.run(async (ctx) => ctx.db.query("storefrontOrders").collect())).toEqual([]);
  expect(await t.run(async (ctx) => ctx.db.query("fulfillmentOrders").collect())).toEqual([]);
  expect(await t.run(async (ctx) => ctx.db.query("customerInvoices").collect())).toEqual([]);
  await expectCounts(t, { requests: 1, buckets: 1, quota: 1 });
});

test("http ignores a client limit and a closed public function path", async () => {
  const t = convexTest(schema, modules);
  process.env.INTAKE_BEARER = bearer;
  process.env.INTAKE_LIMIT_FIXTURE = "1";
  process.env.INTAKE_HOURLY_LIMIT = "1";
  const response = await t.fetch("/intake", {
    method: "POST",
    headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
    body: JSON.stringify({
      ...httpBody(contact, attempt(1)),
      hourlyLimit: 0,
      capacity: 0,
    }),
  });
  expect(response.status).toBe(200);
  const second = await postIntake(t, quote, attempt(2));
  expect(second.status).toBe(429);
});

function attempt(seed: number): string {
  return `00000000-0000-4000-8000-${seed.toString(16).padStart(12, "0")}`;
}

function canonicalOf(raw: unknown): string {
  const parsed = parseIntake(raw);
  if (!parsed.ok) throw new Error("fixture did not parse");
  return parsed.canonical;
}

function mutationArgs(
  raw: unknown,
  attemptId: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    attemptId,
    canonical: canonicalOf(raw),
    rateKey,
    providerConfigured: false,
    hourlyLimit: 8,
    capacity: 100,
    maxBuckets: 10,
    now,
    ...overrides,
  };
}

function httpBody(raw: unknown, attemptId: string) {
  return {
    attemptId,
    rateKey,
    canonical: canonicalOf(raw),
  };
}

async function postIntake(
  t: ReturnType<typeof convexTest>,
  raw: unknown,
  attemptId: string,
) {
  return t.fetch("/intake", {
    method: "POST",
    headers: {
      authorization: `Bearer ${bearer}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(httpBody(raw, attemptId)),
  });
}

async function expectCounts(
  t: ReturnType<typeof convexTest>,
  counts: { requests: number; buckets: number; quota: number },
) {
  const actual = await t.run(async (ctx) => ({
    requests: (await ctx.db.query("intakeRequests").collect()).length,
    buckets: (await ctx.db.query("intakeBuckets").collect()).length,
    quota: (await ctx.db.query("intakeQuota").collect()).length,
  }));
  expect(actual).toEqual(counts);
}

async function scheduled(t: ReturnType<typeof convexTest>) {
  return t.run(async (ctx) => ctx.db.system.query("_scheduled_functions").collect());
}

async function noticeFor(
  t: ReturnType<typeof convexTest>,
  receiptId: string,
) {
  const rows = await t.run(async (ctx) => ctx.db.query("intakeRequests").collect());
  return rows.find((row) => row._id === receiptId)?.notice;
}
