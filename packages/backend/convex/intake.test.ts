import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";

import { STAFF } from "../testing";
import { api, internal } from "./_generated/api";
import {
  INTAKE_BODY_LIMIT,
  INTAKE_FORM_META,
  INTAKE_KINDS,
  canonicalQuantity,
  intakeContact,
  intakeLabel,
  intakeMail,
  intakeStatusCopy,
  intakeSummary,
  isIntakeKind,
  parseIntake,
} from "./intakePayload";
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

const individual = {
  kind: "individual",
  firstName: "Clara",
  lastName: "Barton",
  email: "Clara@Example.com",
  phone: "(657) 555-0199",
  paymentMethod: "insurance",
  message: "Looking for home wound-care supplies.",
} as const;

const creditApplication = {
  kind: "credit_application",
  businessName: "Harbor Clinic LLC",
  businessType: "Outpatient clinic",
  legalForm: "llc",
  inBusinessSince: "2014",
  parentCompany: "Harbor Health Group",
  address: {
    street: "400 Medical Plaza",
    suite: "Suite 210",
    city: "Irvine",
    state: "CA",
    postalCode: "92618",
  },
  applicantName: "Jordan Lee",
  applicantTitle: "Controller",
  email: "Jordan@HarborClinic.example",
  phone: "949-555-0140",
  principalName: "Morgan Reed",
  principalTitle: "Managing Partner",
  principalPhone: "949-555-0141",
  bankReference: {
    institutionName: "Pacific Commercial Bank",
    phone: "949-555-0190",
    cityState: "Irvine, CA",
  },
  tradeReferences: [
    {
      companyName: "MedLine Partner Co",
      contactName: "Sam Ortiz",
      phone: "800-555-0101",
      accountSince: "2018",
      creditLimit: "$15,000",
    },
    {
      companyName: "West Coast Labs",
      phone: "800-555-0102",
    },
  ],
  requestedCreditLimit: "$25,000",
  notes: "Net-30 preferred for monthly clinic restocks.",
  termsAccepted: true,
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
  expect(jobs.map((job) => job.state.kind)).toEqual(["pending", "pending"]);
  const pending = await t.run(async (ctx) => ctx.db.query("intakeRequests").collect());
  expect(pending.find((row) => row.kind === "quote")?.notice).toBe("pending");
  expect(pending.find((row) => row.kind === "quote")?.confirmation).toBe("pending");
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
    expect((await scheduled(t)).map((job) => job.state.kind)).toEqual(["pending", "pending"]);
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

test("intake registry, backwards compatibility, and optional contact/quote fields", () => {
  for (const kind of INTAKE_KINDS) {
    expect(isIntakeKind(kind)).toBe(true);
    expect(INTAKE_FORM_META[kind].kind).toBe(kind);
  }
  expect(isIntakeKind("order")).toBe(false);
  expect(isIntakeKind(null)).toBe(false);
  expect(isIntakeKind(42)).toBe(false);

  const legacyContact = parseIntake(contact);
  expect(legacyContact.ok).toBe(true);
  if (!legacyContact.ok) return;
  expect(legacyContact.canonical).toBe(
    JSON.stringify({
      kind: "contact",
      name: "Ada Lovelace",
      email: "ada@example.com",
      message: "Need a standing order.",
      phone: "(657) 495-3625",
      subject: "Standing order",
    }),
  );
  expect(intakeStatusCopy("contact", "pending", "r1")).toBe(
    "Message recorded. Reference r1. Email delivery has not been confirmed. This is not an order.",
  );
  expect(intakeMail(legacyContact.intake, "r1")).toEqual({
    subject: "Contact request r1",
    text: [
      "Receipt: r1",
      "Name: Ada Lovelace",
      "Email: ada@example.com",
      "Phone: (657) 495-3625",
      "Subject: Standing order",
      "",
      "Need a standing order.",
      "",
      "Recorded by the marketing intake. This is not an order.",
    ].join("\n"),
  });

  const expandedContact = parseIntake({
    ...contact,
    company: "Analytical Clinic",
    departments: ["b2c", "b2b", "b2c"],
  });
  expect(expandedContact.ok).toBe(true);
  if (!expandedContact.ok || expandedContact.intake.kind !== "contact") return;
  expect(expandedContact.intake.company).toBe("Analytical Clinic");
  expect(expandedContact.intake.departments).toEqual(["b2b", "b2c"]);
  expect(intakeContact(expandedContact.intake)).toEqual({
    name: "Ada Lovelace",
    email: "ada@example.com",
    phone: "(657) 495-3625",
    organization: "Analytical Clinic",
  });
  expect(intakeSummary(expandedContact.intake)).toEqual({
    highlights: ["B2B", "B2C", "Analytical Clinic"],
    excerpt: "Need a standing order.",
  });
  expect(intakeMail(expandedContact.intake, "r1").text).toContain("Company: Analytical Clinic");
  expect(intakeMail(expandedContact.intake, "r1").text).toContain("Departments: B2B, B2C");

  const companyFallback = parseIntake({
    kind: "contact",
    name: "Ada Lovelace",
    email: "ada@example.com",
    message: "x".repeat(200),
    company: "Analytical Clinic",
    departments: [],
  });
  expect(companyFallback.ok).toBe(true);
  if (!companyFallback.ok || companyFallback.intake.kind !== "contact") return;
  expect(companyFallback.intake.departments).toBeUndefined();
  expect(intakeLabel(companyFallback.intake)).toBe("Analytical Clinic");
  const companySummary = intakeSummary(companyFallback.intake);
  expect(companySummary.highlights).toEqual([]);
  expect(companySummary.excerpt?.length).toBe(160);
  expect(companySummary.excerpt?.endsWith("…")).toBe(true);

  const bareContact = parseIntake({
    kind: "contact",
    name: "Ada",
    email: "ada@example.com",
    message: "Hello",
  });
  expect(bareContact.ok).toBe(true);
  if (bareContact.ok) expect(intakeLabel(bareContact.intake)).toBe("Contact request");

  expect(parseIntake({ ...contact, departments: "b2b" }).ok).toBe(false);
  expect(parseIntake({ ...contact, departments: null }).ok).toBe(false);
  expect(parseIntake({ ...contact, departments: ["enterprise"] }).ok).toBe(false);

  const legacyQuote = parseIntake(quote);
  expect(legacyQuote.ok).toBe(true);
  if (!legacyQuote.ok) return;
  expect(legacyQuote.canonical).toBe(
    JSON.stringify({
      kind: "quote",
      organization: "Urgent Care North",
      name: "Grace Hopper",
      email: "grace@example.com",
      lines: [
        { label: "Nitrile gloves", quantity: "1.5", unit: "box" },
        { label: "Masks", quantity: "2", unit: "case" },
      ],
      message: "Please price these lines.",
      phone: "6574953625",
      practiceContext: "urgent care",
      productContext: "nitrile gloves",
    }),
  );
  expect(intakeStatusCopy("quote", "accepted", "r2")).toBe(
    "Pricing request recorded. Reference r2. The email provider accepted the message. That is not delivery. This is not an order, a reserved quantity, or an agreed price.",
  );

  const expandedQuote = parseIntake({
    ...quote,
    message: "",
    lines: [{ label: "Nitrile gloves", quantity: "10", unit: "case" }],
    departments: ["b2b"],
    preferredContact: "phone",
    representative: "Alex Rivera",
    referralSource: "Trade show",
  });
  expect(expandedQuote.ok).toBe(true);
  if (!expandedQuote.ok || expandedQuote.intake.kind !== "quote") return;
  expect(expandedQuote.intake.departments).toEqual(["b2b"]);
  expect(expandedQuote.intake.preferredContact).toBe("phone");
  expect(expandedQuote.intake.representative).toBe("Alex Rivera");
  expect(expandedQuote.intake.referralSource).toBe("Trade show");
  expect(intakeSummary(expandedQuote.intake)).toEqual({
    highlights: ["B2B", "Prefer Phone", "1 line", "urgent care", "nitrile gloves"],
    excerpt: "Nitrile gloves: 10 case",
  });
  expect(intakeMail(expandedQuote.intake, "r2").text).toContain("Preferred contact: Phone");
  expect(intakeMail(expandedQuote.intake, "r2").text).toContain("Representative: Alex Rivera");
  expect(intakeMail(expandedQuote.intake, "r2").text).toContain("Referral source: Trade show");
  expect(parseIntake({ ...quote, preferredContact: "sms" }).ok).toBe(false);
});

test("individual intake validates required fields, rejects commerce keys, and formats mail and summary", () => {
  const parsed = parseIntake(individual);
  expect(parsed.ok).toBe(true);
  if (!parsed.ok || parsed.intake.kind !== "individual") return;
  expect(parsed.intake.email).toBe("clara@example.com");
  expect(intakeLabel(parsed.intake)).toBe("Clara Barton");
  expect(intakeContact(parsed.intake)).toEqual({
    name: "Clara Barton",
    email: "clara@example.com",
    phone: "(657) 555-0199",
  });
  expect(intakeSummary(parsed.intake)).toEqual({
    highlights: ["Insurance"],
    excerpt: "Looking for home wound-care supplies.",
  });
  expect(intakeStatusCopy("individual", "pending", "r3")).toBe(
    "Individual inquiry recorded. Reference r3. Email delivery has not been confirmed. This is not an order or insurance verification.",
  );
  const mail = intakeMail(parsed.intake, "r3");
  expect(mail.subject).toBe("Individual inquiry r3");
  expect(mail.text).toContain("Payment method: Insurance");
  expect(mail.text).toContain("This is not an order or insurance verification.");

  const selfPay = parseIntake({
    kind: "individual",
    firstName: "Clara",
    lastName: "Barton",
    email: "clara@example.com",
    phone: "6575550199",
    paymentMethod: "self_pay",
  });
  expect(selfPay.ok).toBe(true);
  if (selfPay.ok) {
    expect(intakeSummary(selfPay.intake)).toEqual({
      highlights: ["Self Pay"],
      excerpt: null,
    });
  }

  expect(parseIntake({ ...individual, phone: "" }).ok).toBe(false);
  expect(parseIntake({ ...individual, paymentMethod: "cash" }).ok).toBe(false);
  expect(parseIntake({ ...individual, payment: "card" }).ok).toBe(false);
  expect(parseIntake({ ...individual, extra: "nope" }).ok).toBe(false);
});

test("credit application enforces termsAccepted, year bounds, nested commerce keys, and fits INTAKE_BODY_LIMIT", async () => {
  const parsed = parseIntake(creditApplication);
  expect(parsed.ok).toBe(true);
  if (!parsed.ok || parsed.intake.kind !== "credit_application") return;
  expect(parsed.intake.email).toBe("jordan@harborclinic.example");
  expect(intakeLabel(parsed.intake)).toBe("Harbor Clinic LLC");
  expect(intakeContact(parsed.intake)).toEqual({
    name: "Jordan Lee",
    email: "jordan@harborclinic.example",
    phone: "949-555-0140",
    organization: "Harbor Clinic LLC",
  });
  expect(intakeSummary(parsed.intake)).toEqual({
    highlights: ["LLC", "Est. 2014", "Irvine, CA", "2 trade refs", "$25,000"],
    excerpt: "Net-30 preferred for monthly clinic restocks.",
  });
  expect(intakeStatusCopy("credit_application", "unconfigured", "r4")).toBe(
    "Credit application recorded. Reference r4. Email delivery is not configured, so this was not sent. This is not credit approval or an order.",
  );
  const mail = intakeMail(parsed.intake, "r4");
  expect(mail.subject).toBe("Credit application r4");
  expect(mail.text).toContain("Legal form: LLC");
  expect(mail.text).toContain("Bank reference: Pacific Commercial Bank | Irvine, CA | 949-555-0190");
  expect(mail.text).toContain("1. MedLine Partner Co | Contact: Sam Ortiz | Phone: 800-555-0101 | Since: 2018 | Limit: $15,000");
  expect(mail.text).toContain("This is not credit approval or an order.");

  const minimalCredit = parseIntake({
    kind: "credit_application",
    businessName: "Solo Practice",
    businessType: "Primary care",
    legalForm: "proprietorship",
    inBusinessSince: "1800",
    address: {
      street: "1 Main St",
      city: "Irvine",
      state: "CA",
      postalCode: "92618",
    },
    applicantName: "Pat Kim",
    applicantTitle: "Owner",
    email: "pat@example.com",
    phone: "9495550100",
    bankReference: { institutionName: "First Bank" },
    tradeReferences: [{ companyName: "Supply Co", phone: "8005550100" }],
    termsAccepted: true,
  });
  expect(minimalCredit.ok).toBe(true);
  if (minimalCredit.ok) {
    expect(intakeSummary(minimalCredit.intake)).toEqual({
      highlights: ["Proprietorship", "Est. 1800", "Irvine, CA", "1 trade ref"],
      excerpt: "Primary care",
    });
  }

  expect(parseIntake({ ...creditApplication, termsAccepted: false }).ok).toBe(false);
  expect(parseIntake({ ...creditApplication, termsAccepted: "true" }).ok).toBe(false);
  const withoutTerms: Record<string, unknown> = { ...creditApplication };
  delete withoutTerms.termsAccepted;
  expect(parseIntake(withoutTerms).ok).toBe(false);

  expect(parseIntake({ ...creditApplication, inBusinessSince: "2100" }).ok).toBe(true);
  expect(parseIntake({ ...creditApplication, inBusinessSince: "1799" }).ok).toBe(false);
  expect(parseIntake({ ...creditApplication, inBusinessSince: "2101" }).ok).toBe(false);
  expect(parseIntake({ ...creditApplication, inBusinessSince: 2014 }).ok).toBe(false);
  expect(parseIntake({ ...creditApplication, tradeReferences: [] }).ok).toBe(false);
  expect(
    parseIntake({
      ...creditApplication,
      tradeReferences: [
        { companyName: "A", phone: "111" },
        { companyName: "B", phone: "222" },
        { companyName: "C", phone: "333" },
        { companyName: "D", phone: "444" },
      ],
    }).ok,
  ).toBe(false);

  expect(parseIntake({ ...creditApplication, agreement: true }).ok).toBe(false);
  expect(
    parseIntake({
      ...creditApplication,
      address: { ...creditApplication.address, price: "10" },
    }).ok,
  ).toBe(false);
  expect(
    parseIntake({
      ...creditApplication,
      bankReference: { ...creditApplication.bankReference, currency: "USD" },
    }).ok,
  ).toBe(false);
  expect(
    parseIntake({
      ...creditApplication,
      tradeReferences: [{ ...creditApplication.tradeReferences[0], invoice: "INV-1" }],
    }).ok,
  ).toBe(false);
  expect(
    parseIntake({
      ...creditApplication,
      address: { ...creditApplication.address, extra: "no" },
    }).ok,
  ).toBe(false);

  const maxCredit = {
    kind: "credit_application" as const,
    businessName: "B".repeat(120),
    businessType: "T".repeat(120),
    legalForm: "proprietorship" as const,
    inBusinessSince: "2024",
    parentCompany: "P".repeat(120),
    address: {
      street: "S".repeat(200),
      suite: "U".repeat(120),
      city: "C".repeat(120),
      state: "A".repeat(80),
      postalCode: "9".repeat(20),
    },
    applicantName: "N".repeat(120),
    applicantTitle: "R".repeat(120),
    email: `${"a".repeat(240)}@example.co`,
    phone: "1".repeat(40),
    principalName: "M".repeat(120),
    principalTitle: "D".repeat(120),
    principalPhone: "2".repeat(40),
    bankReference: {
      institutionName: "I".repeat(120),
      phone: "3".repeat(40),
      cityState: "L".repeat(120),
    },
    tradeReferences: [1, 2, 3].map(() => ({
      companyName: "V".repeat(120),
      contactName: "K".repeat(120),
      phone: "4".repeat(40),
      accountSince: "5".repeat(40),
      creditLimit: "6".repeat(40),
    })),
    requestedCreditLimit: "7".repeat(40),
    notes: "X".repeat(2000),
    termsAccepted: true as const,
  };
  const parsedMax = parseIntake(maxCredit);
  expect(parsedMax.ok).toBe(true);
  if (!parsedMax.ok) return;
  const envelope = JSON.stringify({
    attemptId: attempt(99),
    rateKey,
    canonical: parsedMax.canonical,
  });
  expect(new TextEncoder().encode(envelope).byteLength).toBeLessThan(INTAKE_BODY_LIMIT);

  const t = convexTest(schema, modules);
  process.env.INTAKE_BEARER = bearer;
  const response = await postIntake(t, maxCredit, attempt(99));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ outcome: "recorded" });
});

test("notify uses intakeContact reply_to for individual and credit application submissions", async () => {
  vi.useFakeTimers();
  process.env.SENDGRID_API_KEY = "fixture-key";
  const payloads: unknown[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (_input, init) => {
    payloads.push(JSON.parse(String(init?.body)));
    return new Response("", { status: 202 });
  };
  try {
    const t = convexTest(schema, modules);
    const indResult = await t.mutation(
      internal.intake.accept,
      mutationArgs(individual, attempt(10), { providerConfigured: true }),
    );
    const creditResult = await t.mutation(
      internal.intake.accept,
      mutationArgs(creditApplication, attempt(11), { providerConfigured: true }),
    );
    if (indResult.outcome !== "recorded" || creditResult.outcome !== "recorded") {
      throw new Error("expected recorded receipts");
    }
    await t.action(internal.intake.notify, { id: indResult.receiptId });
    await t.action(internal.intake.notify, { id: creditResult.receiptId });

    expect(payloads[0]).toMatchObject({
      reply_to: { email: "clara@example.com", name: "Clara Barton" },
      subject: `Individual inquiry ${indResult.receiptId}`,
    });
    expect(payloads[1]).toMatchObject({
      reply_to: { email: "jordan@harborclinic.example", name: "Jordan Lee" },
      subject: `Credit application ${creditResult.receiptId}`,
    });
  } finally {
    globalThis.fetch = original;
  }
});

test("formSubmissions counts, list filtering/pagination/resilience, and detail work for staff", async () => {
  const t = convexTest(schema, modules);
  const staff = t.withIdentity(STAFF);

  expect(await staff.query(api.formSubmissions.counts, {})).toEqual({
    newTotal: 0,
    new: { contact: 0, quote: 0, individual: 0, credit_application: 0 },
  });

  const c1 = await t.mutation(
    internal.intake.accept,
    mutationArgs(contact, attempt(20), { now: now + 1_000 }),
  );
  const q1 = await t.mutation(
    internal.intake.accept,
    mutationArgs(quote, attempt(21), { now: now + 2_000 }),
  );
  const i1 = await t.mutation(
    internal.intake.accept,
    mutationArgs(individual, attempt(22), { now: now + 3_000 }),
  );
  const cr1 = await t.mutation(
    internal.intake.accept,
    mutationArgs(creditApplication, attempt(23), { now: now + 4_000 }),
  );
  const c2 = await t.mutation(
    internal.intake.accept,
    mutationArgs(
      { ...contact, company: "Second Clinic", departments: ["b2b"], subject: "Bulk inquiry" },
      attempt(24),
      { now: now + 5_000 },
    ),
  );
  if (
    c1.outcome !== "recorded" ||
    q1.outcome !== "recorded" ||
    i1.outcome !== "recorded" ||
    cr1.outcome !== "recorded" ||
    c2.outcome !== "recorded"
  ) {
    throw new Error("expected all fixtures to record");
  }

  expect(await staff.query(api.formSubmissions.counts, {})).toEqual({
    newTotal: 5,
    new: { contact: 2, quote: 1, individual: 1, credit_application: 1 },
  });

  const page1 = await staff.query(api.formSubmissions.list, {
    paginationOpts: { numItems: 2, cursor: null },
  });
  expect(page1.isDone).toBe(false);
  expect(page1.page.map((row) => row.receiptId)).toEqual([c2.receiptId, cr1.receiptId]);
  expect(page1.page[0]).toMatchObject({
    receiptId: c2.receiptId,
    kind: "contact",
    label: "Bulk inquiry",
    notice: "unconfigured",
    providerStatus: null,
    recordedAt: now + 5_000,
    contactName: "Ada Lovelace",
    contactEmail: "ada@example.com",
    contactPhone: "(657) 495-3625",
    organization: "Second Clinic",
    highlights: ["B2B", "Second Clinic"],
    excerpt: "Need a standing order.",
  });
  expect(page1.page[1]).toMatchObject({
    receiptId: cr1.receiptId,
    kind: "credit_application",
    label: "Harbor Clinic LLC",
    contactName: "Jordan Lee",
    contactEmail: "jordan@harborclinic.example",
    contactPhone: "949-555-0140",
    organization: "Harbor Clinic LLC",
    highlights: ["LLC", "Est. 2014", "Irvine, CA", "2 trade refs", "$25,000"],
  });

  const page2 = await staff.query(api.formSubmissions.list, {
    paginationOpts: { numItems: 2, cursor: page1.continueCursor },
  });
  const page3 = await staff.query(api.formSubmissions.list, {
    paginationOpts: { numItems: 2, cursor: page2.continueCursor },
  });
  expect(page3.isDone).toBe(true);
  expect(
    [...page1.page, ...page2.page, ...page3.page].map((row) => row.receiptId),
  ).toEqual([c2.receiptId, cr1.receiptId, i1.receiptId, q1.receiptId, c1.receiptId]);

  const contactOnly = await staff.query(api.formSubmissions.list, {
    kind: "contact",
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(contactOnly.page.map((row) => row.receiptId)).toEqual([c2.receiptId, c1.receiptId]);

  const creditOnly = await staff.query(api.formSubmissions.list, {
    kind: "credit_application",
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(creditOnly.page.map((row) => row.receiptId)).toEqual([cr1.receiptId]);

  const detail = await staff.query(api.formSubmissions.detail, {
    receiptId: cr1.receiptId,
  });
  expect(detail).toMatchObject({
    receiptId: cr1.receiptId,
    notice: "unconfigured",
    providerStatus: null,
    recordedAt: now + 4_000,
    intake: {
      kind: "credit_application",
      businessName: "Harbor Clinic LLC",
      termsAccepted: true,
    },
  });
  expect(await staff.query(api.formSubmissions.detail, { receiptId: "invalid/id!" })).toBeNull();
  expect(await staff.query(api.formSubmissions.detail, { receiptId: "missing" })).toBeNull();

  const skuId = await t.run((ctx) =>
    ctx.db.insert("skus", {
      sku: "NOT-INTAKE",
      title: "Other table",
      slug: "other-table",
      distributionClass: "otc",
      status: "active",
    }),
  );
  expect(await staff.query(api.formSubmissions.detail, { receiptId: skuId })).toBeNull();

  const corruptId = await t.run((ctx) =>
    ctx.db.insert("intakeRequests", {
      attemptId: attempt(98),
      digest: "00".repeat(32),
      canonical: "{not-json",
      kind: "contact",
      notice: "unconfigured",
      recordedAt: now + 6_000,
      rateKey,
      label: "Corrupt row",
    }),
  );
  const withCorrupt = await staff.query(api.formSubmissions.list, {
    kind: "contact",
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(withCorrupt.page[0]).toMatchObject({
    receiptId: corruptId,
    label: "Corrupt row",
    contactName: null,
    contactEmail: null,
    contactPhone: null,
    organization: null,
    highlights: [],
    excerpt: null,
    sourcePath: null,
    campaign: null,
  });
  expect(await staff.query(api.formSubmissions.detail, { receiptId: corruptId })).toBeNull();
});

test("attribution parses, round-trips, formats mail, and preserves summary across all four intake kinds", () => {
  const fixtures = [
    { raw: contact, sourcePath: "/solutions/clinic-restock", campaign: "Q4 Clinic Restock" },
    { raw: quote, sourcePath: "/campaigns/nitrile-gloves/", campaign: "Spring Nitrile Promo" },
    { raw: individual, sourcePath: "/", campaign: "Home Care Direct" },
    {
      raw: creditApplication,
      sourcePath: "/partners/net-30_v1.2~launch",
      campaign: "Net-30 Partner Launch",
    },
  ] as const;

  for (const { raw, sourcePath, campaign } of fixtures) {
    const baseline = parseIntake(raw);
    expect(baseline.ok).toBe(true);
    if (!baseline.ok) continue;

    const baselineMail = intakeMail(baseline.intake, "r-attr");
    expect(baselineMail.text).not.toContain("Source page:");
    expect(baselineMail.text).not.toContain("Campaign:");

    const cleared = parseIntake({ ...raw, sourcePath: "", campaign: "" });
    expect(cleared.ok).toBe(true);
    if (cleared.ok) {
      expect(cleared.canonical).toBe(baseline.canonical);
      expect("sourcePath" in cleared.intake).toBe(false);
      expect("campaign" in cleared.intake).toBe(false);
    }

    const nulled = parseIntake({ ...raw, sourcePath: null, campaign: null });
    expect(nulled.ok).toBe(true);
    if (nulled.ok) {
      expect(nulled.canonical).toBe(baseline.canonical);
    }

    const attributed = parseIntake({
      ...raw,
      sourcePath: ` ${sourcePath} `,
      campaign: `  ${campaign}  `,
    });
    expect(attributed.ok).toBe(true);
    if (!attributed.ok) continue;
    expect(attributed.intake.sourcePath).toBe(sourcePath);
    expect(attributed.intake.campaign).toBe(campaign);

    const roundTripped = parseIntake(JSON.parse(attributed.canonical));
    expect(roundTripped.ok).toBe(true);
    if (roundTripped.ok) {
      expect(roundTripped.intake).toEqual(attributed.intake);
      expect(roundTripped.canonical).toBe(attributed.canonical);
    }

    const attributedMail = intakeMail(attributed.intake, "r-attr");
    expect(attributedMail.text).toContain(`Source page: ${sourcePath}`);
    expect(attributedMail.text).toContain(`Campaign: ${campaign}`);
    expect(intakeSummary(attributed.intake)).toEqual(intakeSummary(baseline.intake));
  }

  const onlySource = parseIntake({ ...contact, sourcePath: "/dental" });
  expect(onlySource.ok).toBe(true);
  if (onlySource.ok) {
    expect(onlySource.intake.sourcePath).toBe("/dental");
    expect("campaign" in onlySource.intake).toBe(false);
    const mail = intakeMail(onlySource.intake, "r-src");
    expect(mail.text).toContain("Source page: /dental");
    expect(mail.text).not.toContain("Campaign:");
  }

  const onlyCampaign = parseIntake({ ...contact, campaign: "Trade Show 2026" });
  expect(onlyCampaign.ok).toBe(true);
  if (onlyCampaign.ok) {
    expect("sourcePath" in onlyCampaign.intake).toBe(false);
    expect(onlyCampaign.intake.campaign).toBe("Trade Show 2026");
    const mail = intakeMail(onlyCampaign.intake, "r-cmp");
    expect(mail.text).not.toContain("Source page:");
    expect(mail.text).toContain("Campaign: Trade Show 2026");
  }

  const maxLengthAttribution = parseIntake({
    ...contact,
    sourcePath: `/${"a".repeat(199)}`,
    campaign: "c".repeat(120),
  });
  expect(maxLengthAttribution.ok).toBe(true);
});

test("parseIntake rejects malformed sourcePath and campaign values", () => {
  const invalidSourcePaths: unknown[] = [
    "https://evil.example",
    "//evil.example",
    "//",
    "/a//b",
    "contact",
    "/bad?x=1",
    "/bad#hash",
    "/a/../b",
    "/..",
    "/has space",
    "/line\nbreak",
    "/tab\tchar",
    "   ",
    `/${"a".repeat(200)}`,
    123,
    true,
  ];

  for (const sourcePath of invalidSourcePaths) {
    expect(parseIntake({ ...contact, sourcePath }).ok).toBe(false);
    expect(parseIntake({ ...quote, sourcePath }).ok).toBe(false);
    expect(parseIntake({ ...individual, sourcePath }).ok).toBe(false);
    expect(parseIntake({ ...creditApplication, sourcePath }).ok).toBe(false);
  }

  const invalidCampaigns: unknown[] = [
    "line1\nline2",
    "line1\r\nline2",
    "tab\there",
    "   ",
    "c".repeat(121),
    42,
    false,
  ];

  for (const campaign of invalidCampaigns) {
    expect(parseIntake({ ...contact, campaign }).ok).toBe(false);
    expect(parseIntake({ ...quote, campaign }).ok).toBe(false);
    expect(parseIntake({ ...individual, campaign }).ok).toBe(false);
    expect(parseIntake({ ...creditApplication, campaign }).ok).toBe(false);
  }
});

test("formSubmissions list and detail expose attribution when present and null when omitted", async () => {
  const t = convexTest(schema, modules);
  const staff = t.withIdentity(STAFF);

  const attributed = await t.mutation(
    internal.intake.accept,
    mutationArgs(
      {
        ...quote,
        sourcePath: "/landing/urgent-care-supplies",
        campaign: "Urgent Care Q4",
      },
      attempt(30),
      { now: now + 1_000 },
    ),
  );
  const partial = await t.mutation(
    internal.intake.accept,
    mutationArgs(
      {
        ...individual,
        sourcePath: "/direct-patient",
      },
      attempt(31),
      { now: now + 2_000 },
    ),
  );
  const omitted = await t.mutation(
    internal.intake.accept,
    mutationArgs(contact, attempt(32), { now: now + 3_000 }),
  );
  if (
    attributed.outcome !== "recorded" ||
    partial.outcome !== "recorded" ||
    omitted.outcome !== "recorded"
  ) {
    throw new Error("expected all attribution fixtures to record");
  }

  const listed = await staff.query(api.formSubmissions.list, {
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(listed.page.map((row) => ({
    receiptId: row.receiptId,
    sourcePath: row.sourcePath,
    campaign: row.campaign,
  }))).toEqual([
    { receiptId: omitted.receiptId, sourcePath: null, campaign: null },
    { receiptId: partial.receiptId, sourcePath: "/direct-patient", campaign: null },
    {
      receiptId: attributed.receiptId,
      sourcePath: "/landing/urgent-care-supplies",
      campaign: "Urgent Care Q4",
    },
  ]);

  const attributedDetail = await staff.query(api.formSubmissions.detail, {
    receiptId: attributed.receiptId,
  });
  expect(attributedDetail?.intake).toMatchObject({
    kind: "quote",
    sourcePath: "/landing/urgent-care-supplies",
    campaign: "Urgent Care Q4",
  });

  const omittedDetail = await staff.query(api.formSubmissions.detail, {
    receiptId: omitted.receiptId,
  });
  expect(omittedDetail).not.toBeNull();
  if (omittedDetail) {
    expect("sourcePath" in omittedDetail.intake).toBe(false);
    expect("campaign" in omittedDetail.intake).toBe(false);
  }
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
