import { convexTest, type TestConvex } from "convex-test";
import { ConvexError } from "convex/values";
import { afterEach, expect, test, vi } from "vitest";

import { STAFF } from "../testing";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  INTAKE_FORM_META,
  INTAKE_KINDS,
  confirmationMail,
  intakeMail,
  parseIntake,
  type IntakeKind,
} from "./intakePayload";
import {
  LOST_REASONS,
  LOST_REASON_LABELS,
  OUTCOMES,
  OUTCOME_LABELS,
  workOf,
  type IntakeOutcomeInput,
} from "./lib/intakeWork";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
const rateKey = "ab".repeat(32);
const baseNow = 1_700_000_000_000;

const actorA = { userId: "user_staff_a", orgId: "org_admin" };
const actorB = { userId: "user_staff_b", orgId: "org_admin" };
const staffAIdentity = { ...STAFF, subject: actorA.userId };
const staffBIdentity = { ...STAFF, subject: actorB.userId };

const contactFixture = {
  kind: "contact",
  name: "SENTINEL_NAME_ADA",
  email: "Ada@Example.com",
  phone: "(657) 495-3625",
  company: "SENTINEL_COMPANY_NORTH",
  subject: "SENTINEL_SUBJECT_STANDING",
  message: "SENTINEL_MESSAGE_BODY_TEXT",
} as const;

const quoteFixture = {
  kind: "quote",
  organization: "Harbor Clinic, LLC",
  name: "SENTINEL_QUOTE_NAME",
  email: "grace@harbor.example",
  phone: "6574953625",
  practiceContext: "SENTINEL_PRACTICE_CTX",
  productContext: "SENTINEL_PRODUCT_CTX",
  message: "SENTINEL_QUOTE_MESSAGE",
  lines: [{ label: "SENTINEL_GLOVES_LINE", quantity: "10", unit: "case" }],
} as const;

const individualFixture = {
  kind: "individual",
  firstName: "SENTINEL_FIRST_CLARA",
  lastName: "SENTINEL_LAST_BARTON",
  email: "clara@example.com",
  phone: "(657) 555-0199",
  paymentMethod: "self_pay",
  message: "SENTINEL_INDIVIDUAL_MSG",
} as const;

const creditFixture = {
  kind: "credit_application",
  businessName: "Pacific Medical Supply Inc",
  businessType: "SENTINEL_BIZ_TYPE",
  legalForm: "corporation",
  inBusinessSince: "2015",
  address: {
    street: "SENTINEL_STREET_400",
    city: "Irvine",
    state: "CA",
    postalCode: "92618",
  },
  applicantName: "SENTINEL_APPLICANT_JORDAN",
  applicantTitle: "Controller",
  email: "jordan@pacific.example",
  phone: "949-555-0140",
  bankReference: { institutionName: "SENTINEL_BANK_NAME" },
  tradeReferences: [{ companyName: "SENTINEL_TRADE_REF", phone: "800-555-0101" }],
  notes: "SENTINEL_CREDIT_NOTES",
  termsAccepted: true,
} as const;

afterEach(() => {
  delete process.env.SENDGRID_API_KEY;
  delete process.env.CONTACT_EMAIL_TO;
  delete process.env.CONTACT_EMAIL_FROM;
  delete process.env.WMS_URL;
  delete process.env.WMS_COMMAND_BEARER;
  vi.useRealTimers();
});

function attempt(seed: number): string {
  return `00000000-0000-4000-8000-${seed.toString(16).padStart(12, "0")}`;
}

async function record(
  t: TestConvex<typeof schema>,
  raw: unknown,
  seed: number,
  overrides: Record<string, unknown> = {},
): Promise<Id<"intakeRequests">> {
  const parsed = parseIntake(raw);
  if (!parsed.ok) throw new Error("fixture failed to parse");
  const result = await t.mutation(internal.intake.accept, {
    attemptId: attempt(seed),
    canonical: parsed.canonical,
    rateKey,
    providerConfigured: false,
    hourlyLimit: 100,
    capacity: 1_000,
    maxBuckets: 100,
    now: baseNow + seed * 1_000,
    ...overrides,
  });
  if (result.outcome !== "recorded") {
    throw new Error(`expected recorded, got ${result.outcome}`);
  }
  return result.receiptId;
}

async function refusedCode(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ConvexError) {
      const data =
        typeof error.data === "string" ? JSON.parse(error.data) : error.data;
      if (data && typeof data === "object" && "code" in data) {
        return String((data as { code: unknown }).code);
      }
    }
    throw error;
  }
  throw new Error("expected ConvexError refusal, but promise resolved");
}

test("intakeWork registries, labels, and workOf default", () => {
  expect(workOf({})).toEqual({ stage: "new" });
  expect(workOf({ work: { stage: "open", owner: "u1", since: 10 } })).toEqual({
    stage: "open",
    owner: "u1",
    since: 10,
  });
  for (const kind of INTAKE_KINDS) {
    for (const outcomeKind of OUTCOMES[kind]) {
      expect(OUTCOME_LABELS[outcomeKind].length).toBeGreaterThan(0);
    }
  }
  for (const reason of LOST_REASONS) {
    expect(LOST_REASON_LABELS[reason].length).toBeGreaterThan(0);
  }
});

test("transitions, refusals, retry convergence, and timeline events", async () => {
  const t = convexTest(schema, modules);
  const staffA = t.withIdentity(staffAIdentity);
  const id = await record(t, contactFixture, 1);

  // Missing / malformed receipt ids refuse not_found across all submission commands.
  for (const badId of ["missing", "bad/id!"]) {
    expect(
      await refusedCode(
        t.mutation(internal.intake.take, { actor: actorA, receiptId: badId }),
      ),
    ).toBe("not_found");
    expect(
      await refusedCode(
        t.mutation(internal.intake.note, {
          actor: actorA,
          receiptId: badId,
          text: "hello",
        }),
      ),
    ).toBe("not_found");
    expect(
      await refusedCode(
        t.mutation(internal.intake.close, {
          actor: actorA,
          receiptId: badId,
          outcome: { kind: "spam" },
        }),
      ),
    ).toBe("not_found");
    expect(
      await refusedCode(
        t.mutation(internal.intake.reopen, { actor: actorA, receiptId: badId }),
      ),
    ).toBe("not_found");
  }

  // Reopen on new is a convergent no-op with no event.
  const reopenNew = await t.mutation(internal.intake.reopen, {
    actor: actorA,
    receiptId: id,
  });
  expect(reopenNew.work).toEqual({ stage: "new" });
  expect((await staffA.query(api.formSubmissions.detail, { receiptId: id }))?.events).toEqual([]);

  // Note works on new, trims text, rejects blank and >2000 chars, and converges on retry.
  expect(
    await refusedCode(
      t.mutation(internal.intake.note, {
        actor: actorA,
        receiptId: id,
        text: "   ",
      }),
    ),
  ).toBe("note_required");
  expect(
    await refusedCode(
      t.mutation(internal.intake.note, {
        actor: actorA,
        receiptId: id,
        text: "a".repeat(2_001),
      }),
    ),
  ).toBe("note_too_long");

  const firstNote = await t.mutation(internal.intake.note, {
    actor: actorA,
    receiptId: id,
    text: "  Initial triage note  ",
  });
  const retryNote = await t.mutation(internal.intake.note, {
    actor: actorA,
    receiptId: id,
    text: "Initial triage note",
  });
  expect(retryNote.eventId).toBe(firstNote.eventId);

  // Take from new -> open; repeat take by same actor is a no-op.
  const takenA = await t.mutation(internal.intake.take, {
    actor: actorA,
    receiptId: id,
  });
  expect(takenA.work).toMatchObject({ stage: "open", owner: actorA.userId });
  const retryTakeA = await t.mutation(internal.intake.take, {
    actor: actorA,
    receiptId: id,
  });
  expect(retryTakeA.work).toEqual(takenA.work);

  // Take over by another staff member records `from`.
  const takenB = await t.mutation(internal.intake.take, {
    actor: actorB,
    receiptId: id,
  });
  expect(takenB.work).toMatchObject({ stage: "open", owner: actorB.userId });

  // Reopen while already open is a no-op (keeps current owner, no event).
  const reopenOpen = await t.mutation(internal.intake.reopen, {
    actor: actorA,
    receiptId: id,
  });
  expect(reopenOpen.work).toEqual(takenB.work);

  // Note on open works.
  await t.mutation(internal.intake.note, {
    actor: actorB,
    receiptId: id,
    text: "Sent reply by email",
  });

  // Close from open -> closed; repeat with same outcome converges; different outcome refuses closed.
  const closed = await t.mutation(internal.intake.close, {
    actor: actorB,
    receiptId: id,
    outcome: { kind: "answered" },
  });
  expect(closed.work).toMatchObject({
    stage: "closed",
    outcome: { kind: "answered" },
    by: actorB.userId,
  });
  const retryClose = await t.mutation(internal.intake.close, {
    actor: actorA,
    receiptId: id,
    outcome: { kind: "answered" },
  });
  expect(retryClose.work).toEqual(closed.work);
  expect(
    await refusedCode(
      t.mutation(internal.intake.close, {
        actor: actorA,
        receiptId: id,
        outcome: { kind: "spam" },
      }),
    ),
  ).toBe("closed");

  // Take on closed refuses `closed`.
  expect(
    await refusedCode(
      t.mutation(internal.intake.take, { actor: actorA, receiptId: id }),
    ),
  ).toBe("closed");

  // Note still works on closed.
  await t.mutation(internal.intake.note, {
    actor: actorA,
    receiptId: id,
    text: "Post-close audit note",
  });

  // Reopen from closed -> open owned by actor; retry converges without duplicate event.
  const reopened = await t.mutation(internal.intake.reopen, {
    actor: actorA,
    receiptId: id,
  });
  expect(reopened.work).toMatchObject({ stage: "open", owner: actorA.userId });
  const retryReopen = await t.mutation(internal.intake.reopen, {
    actor: actorA,
    receiptId: id,
  });
  expect(retryReopen.work).toEqual(reopened.work);

  // Timeline is oldest-first and has zero duplicate retry events.
  const detail = await staffA.query(api.formSubmissions.detail, {
    receiptId: id,
  });
  expect(detail?.events.map((e) => ({ by: e.by, entry: e.entry }))).toEqual([
    { by: actorA.userId, entry: { kind: "note", text: "Initial triage note" } },
    { by: actorA.userId, entry: { kind: "taken" } },
    { by: actorB.userId, entry: { kind: "taken", from: actorA.userId } },
    { by: actorB.userId, entry: { kind: "note", text: "Sent reply by email" } },
    {
      by: actorB.userId,
      entry: { kind: "closed", outcome: { kind: "answered" } },
    },
    {
      by: actorA.userId,
      entry: { kind: "note", text: "Post-close audit note" },
    },
    { by: actorA.userId, entry: { kind: "reopened" } },
  ]);
});

test("outcome-kind validation per form, credit limit, decline reason, and duplicate target rules", async () => {
  const t = convexTest(schema, modules);
  const contactId = await record(t, contactFixture, 10);
  const quoteId = await record(t, quoteFixture, 11);
  const individualId = await record(t, individualFixture, 12);
  const creditId = await record(t, creditFixture, 13);
  const dupBaseId = await record(t, contactFixture, 14);
  const dupClosedId = await record(t, contactFixture, 15);

  const sampleOutcome = (
    kind: IntakeOutcomeInput["kind"],
  ): IntakeOutcomeInput => {
    switch (kind) {
      case "answered":
        return { kind: "answered" };
      case "quoted":
        return { kind: "quoted" };
      case "lost":
        return { kind: "lost", reason: "price" };
      case "approved":
        return { kind: "approved", limitCents: 250_000, terms: "net_30" };
      case "declined":
        return { kind: "declined", reason: "Insufficient trade history" };
      case "no_response":
        return { kind: "no_response" };
      case "duplicate":
        return { kind: "duplicate", of: dupBaseId };
      case "spam":
        return { kind: "spam" };
    }
  };

  const allOutcomeKinds = Object.keys(
    OUTCOME_LABELS,
  ) as Array<IntakeOutcomeInput["kind"]>;
  const byKindId: Record<IntakeKind, Id<"intakeRequests">> = {
    contact: contactId,
    quote: quoteId,
    individual: individualId,
    credit_application: creditId,
  };

  // Every disallowed outcome kind refuses `outcome_not_allowed` on each form kind.
  for (const kind of INTAKE_KINDS) {
    const allowed = new Set<string>(OUTCOMES[kind]);
    for (const outcomeKind of allOutcomeKinds) {
      if (allowed.has(outcomeKind)) continue;
      expect(
        await refusedCode(
          t.mutation(internal.intake.close, {
            actor: actorA,
            receiptId: byKindId[kind],
            outcome: sampleOutcome(outcomeKind),
          }),
        ),
        `${kind} should refuse ${outcomeKind}`,
      ).toBe("outcome_not_allowed");
    }
  }

  // Credit approved limitCents validation: positive integer <= 100_000_000.
  for (const badLimit of [0, -100, 12.5, 100_000_001]) {
    expect(
      await refusedCode(
        t.mutation(internal.intake.close, {
          actor: actorA,
          receiptId: creditId,
          outcome: { kind: "approved", limitCents: badLimit, terms: "net_30" },
        }),
      ),
    ).toBe("invalid_credit_limit");
  }

  // Credit declined reason validation: 1..500 trimmed chars.
  for (const badReason of ["", "   ", "r".repeat(501)]) {
    expect(
      await refusedCode(
        t.mutation(internal.intake.close, {
          actor: actorA,
          receiptId: creditId,
          outcome: { kind: "declined", reason: badReason },
        }),
      ),
    ).toBe("invalid_decline_reason");
  }

  // Valid declined closes and converges on retry even with surrounding spaces.
  const declined = await t.mutation(internal.intake.close, {
    actor: actorA,
    receiptId: creditId,
    outcome: { kind: "declined", reason: "  Missing references  " },
  });
  expect(declined.work).toMatchObject({
    stage: "closed",
    outcome: { kind: "declined", reason: "Missing references" },
  });
  const declinedRetry = await t.mutation(internal.intake.close, {
    actor: actorB,
    receiptId: creditId,
    outcome: { kind: "declined", reason: "Missing references" },
  });
  expect(declinedRetry.work).toEqual(declined.work);

  // Reopen credit app and approve at the exact upper bound 100_000_000.
  await t.mutation(internal.intake.reopen, { actor: actorA, receiptId: creditId });
  const approved = await t.mutation(internal.intake.close, {
    actor: actorA,
    receiptId: creditId,
    outcome: { kind: "approved", limitCents: 100_000_000, terms: "net_30" },
  });
  expect(approved.work).toMatchObject({
    stage: "closed",
    outcome: { kind: "approved", limitCents: 100_000_000, terms: "net_30" },
  });

  // Duplicate validation: cannot reference missing, wrong-table, self, or another duplicate.
  const skuId = await t.run((ctx) =>
    ctx.db.insert("skus", {
      sku: "DUP-CHECK",
      title: "Not intake",
      slug: "not-intake",
      distributionClass: "otc",
      status: "active",
    }),
  );
  for (const badTarget of ["missing", "bad/id", skuId, contactId]) {
    expect(
      await refusedCode(
        t.mutation(internal.intake.close, {
          actor: actorA,
          receiptId: contactId,
          outcome: { kind: "duplicate", of: badTarget },
        }),
      ),
    ).toBe("invalid_duplicate");
  }

  // Mark dupClosedId as duplicate of dupBaseId, then verify contactId cannot mark as duplicate of dupClosedId.
  await t.mutation(internal.intake.close, {
    actor: actorA,
    receiptId: dupClosedId,
    outcome: { kind: "duplicate", of: dupBaseId },
  });
  expect(
    await refusedCode(
      t.mutation(internal.intake.close, {
        actor: actorA,
        receiptId: contactId,
        outcome: { kind: "duplicate", of: dupClosedId },
      }),
    ),
  ).toBe("invalid_duplicate");

  // Direct close from `new` works for quote lost and individual answered.
  const lostQuote = await t.mutation(internal.intake.close, {
    actor: actorA,
    receiptId: quoteId,
    outcome: { kind: "lost", reason: "other_supplier" },
  });
  expect(lostQuote.work).toMatchObject({
    stage: "closed",
    outcome: { kind: "lost", reason: "other_supplier" },
  });
  const answeredInd = await t.mutation(internal.intake.close, {
    actor: actorA,
    receiptId: individualId,
    outcome: { kind: "answered" },
  });
  expect(answeredInd.work).toMatchObject({
    stage: "closed",
    outcome: { kind: "answered" },
  });
});

test("counters and overview.totals stay exact across accept, take, close, and reopen", async () => {
  const t = convexTest(schema, modules);
  const staff = t.withIdentity(staffAIdentity);

  const expectNewCounts = async (expected: Record<IntakeKind, number>) => {
    const newTotal = Object.values(expected).reduce((sum, n) => sum + n, 0);
    expect(await staff.query(api.formSubmissions.counts, {})).toEqual({
      new: expected,
      newTotal,
    });
    expect((await staff.query(api.overview.totals, {})).intake).toEqual({
      new: newTotal,
    });
  };

  await expectNewCounts({
    contact: 0,
    quote: 0,
    individual: 0,
    credit_application: 0,
  });

  const c1 = await record(t, contactFixture, 20);
  const c2 = await record(t, contactFixture, 21);
  const q1 = await record(t, quoteFixture, 22);
  const i1 = await record(t, individualFixture, 23);
  const cr1 = await record(t, creditFixture, 24);
  await expectNewCounts({
    contact: 2,
    quote: 1,
    individual: 1,
    credit_application: 1,
  });

  // Replay does not double-count.
  const parsedContact = parseIntake(contactFixture);
  if (!parsedContact.ok) throw new Error("expected contact");
  await t.mutation(internal.intake.accept, {
    attemptId: attempt(20),
    canonical: parsedContact.canonical,
    rateKey,
    providerConfigured: false,
    hourlyLimit: 100,
    capacity: 1_000,
    maxBuckets: 100,
    now: baseNow + 20_000,
  });
  await expectNewCounts({
    contact: 2,
    quote: 1,
    individual: 1,
    credit_application: 1,
  });

  // Taking c1 moves it new -> open (decrements contact once; retry/takeover leave it unchanged).
  await t.mutation(internal.intake.take, { actor: actorA, receiptId: c1 });
  await t.mutation(internal.intake.take, { actor: actorA, receiptId: c1 });
  await t.mutation(internal.intake.take, { actor: actorB, receiptId: c1 });
  await expectNewCounts({
    contact: 1,
    quote: 1,
    individual: 1,
    credit_application: 1,
  });

  // Closing c1 from open does NOT decrement new again.
  await t.mutation(internal.intake.close, {
    actor: actorB,
    receiptId: c1,
    outcome: { kind: "answered" },
  });
  await expectNewCounts({
    contact: 1,
    quote: 1,
    individual: 1,
    credit_application: 1,
  });

  // Closing c2 directly from new decrements contact once; retry does not decrement again.
  await t.mutation(internal.intake.close, {
    actor: actorA,
    receiptId: c2,
    outcome: { kind: "spam" },
  });
  await t.mutation(internal.intake.close, {
    actor: actorA,
    receiptId: c2,
    outcome: { kind: "spam" },
  });
  await expectNewCounts({
    contact: 0,
    quote: 1,
    individual: 1,
    credit_application: 1,
  });

  // Reopening c2 moves closed -> open (does NOT increment new).
  await t.mutation(internal.intake.reopen, { actor: actorA, receiptId: c2 });
  await expectNewCounts({
    contact: 0,
    quote: 1,
    individual: 1,
    credit_application: 1,
  });

  // Closing remaining new items zeroes every counter.
  await t.mutation(internal.intake.close, {
    actor: actorA,
    receiptId: q1,
    outcome: { kind: "quoted" },
  });
  await t.mutation(internal.intake.take, { actor: actorA, receiptId: i1 });
  await t.mutation(internal.intake.close, {
    actor: actorA,
    receiptId: cr1,
    outcome: { kind: "no_response" },
  });
  await expectNewCounts({
    contact: 0,
    quote: 0,
    individual: 0,
    credit_application: 0,
  });
});

test("list views (new oldest-first, open, mine, closed, all) and kind filters", async () => {
  const t = convexTest(schema, modules);
  const staffA = t.withIdentity(staffAIdentity);
  const staffB = t.withIdentity(staffBIdentity);

  const c1 = await record(t, contactFixture, 30); // t+30s -> stays new
  const q1 = await record(t, quoteFixture, 31); // t+31s -> taken by A
  const c2 = await record(t, contactFixture, 32); // t+32s -> taken by A, then closed
  const i1 = await record(t, individualFixture, 33); // t+33s -> taken by B
  const c3 = await record(t, contactFixture, 34); // t+34s -> stays new

  await t.mutation(internal.intake.take, { actor: actorA, receiptId: q1 });
  await t.mutation(internal.intake.take, { actor: actorA, receiptId: c2 });
  await t.mutation(internal.intake.close, {
    actor: actorA,
    receiptId: c2,
    outcome: { kind: "answered" },
  });
  await t.mutation(internal.intake.take, { actor: actorB, receiptId: i1 });

  const opts = { numItems: 20, cursor: null };

  // New is oldest-first.
  const newRows = await staffA.query(api.formSubmissions.list, {
    view: "new",
    paginationOpts: opts,
  });
  expect(newRows.page.map((r) => r.receiptId)).toEqual([c1, c3]);
  expect(newRows.page[0]).toMatchObject({
    work: { stage: "new" },
    confirmation: "skipped",
  });

  // Open is newest-first across all owners.
  const openRows = await staffA.query(api.formSubmissions.list, {
    view: "open",
    paginationOpts: opts,
  });
  expect(openRows.page.map((r) => r.receiptId)).toEqual([i1, q1]);

  // Mine returns only open rows owned by the calling Clerk subject (never closed, never other owner).
  const mineA = await staffA.query(api.formSubmissions.list, {
    view: "mine",
    paginationOpts: opts,
  });
  expect(mineA.page.map((r) => r.receiptId)).toEqual([q1]);
  expect(mineA.page[0]?.work).toMatchObject({
    stage: "open",
    owner: actorA.userId,
  });

  const mineB = await staffB.query(api.formSubmissions.list, {
    view: "mine",
    paginationOpts: opts,
  });
  expect(mineB.page.map((r) => r.receiptId)).toEqual([i1]);

  // Mine filtered by kind.
  const mineAContact = await staffA.query(api.formSubmissions.list, {
    view: "mine",
    kind: "contact",
    paginationOpts: opts,
  });
  expect(mineAContact.page).toEqual([]);
  const mineAQuote = await staffA.query(api.formSubmissions.list, {
    view: "mine",
    kind: "quote",
    paginationOpts: opts,
  });
  expect(mineAQuote.page.map((r) => r.receiptId)).toEqual([q1]);

  // Taking over q1 by B moves it from A's mine to B's mine.
  await t.mutation(internal.intake.take, { actor: actorB, receiptId: q1 });
  expect(
    (
      await staffA.query(api.formSubmissions.list, {
        view: "mine",
        paginationOpts: opts,
      })
    ).page,
  ).toEqual([]);
  expect(
    (
      await staffB.query(api.formSubmissions.list, {
        view: "mine",
        paginationOpts: opts,
      })
    ).page.map((r) => r.receiptId),
  ).toEqual([i1, q1]);

  // Closed view returns closed rows with outcome.
  const closedRows = await staffA.query(api.formSubmissions.list, {
    view: "closed",
    paginationOpts: opts,
  });
  expect(closedRows.page.map((r) => r.receiptId)).toEqual([c2]);
  expect(closedRows.page[0]?.work).toMatchObject({
    stage: "closed",
    outcome: { kind: "answered" },
    by: actorA.userId,
  });

  // All view with kind filter returns newest-first across every stage.
  const allContact = await staffA.query(api.formSubmissions.list, {
    view: "all",
    kind: "contact",
    paginationOpts: opts,
  });
  expect(allContact.page.map((r) => r.receiptId)).toEqual([c3, c2, c1]);
});

test("settings defaults, validation, normalization, retry convergence, and staff notice recipients + WMS link", async () => {
  vi.useFakeTimers();
  const t = convexTest(schema, modules);
  const staff = t.withIdentity(staffAIdentity);

  // Defaults without CONTACT_EMAIL_TO fall back to customercare@totalhealth.supply.
  const initialDefaults = await staff.query(api.formSubmissions.settings, {});
  expect(initialDefaults).toEqual(
    INTAKE_KINDS.map((kind) => ({
      kind,
      recipients: ["customercare@totalhealth.supply"],
      confirm: true,
      isDefault: true,
      updatedAt: null,
      updatedBy: null,
    })),
  );

  // Defaults with CONTACT_EMAIL_TO pick it up.
  process.env.CONTACT_EMAIL_TO = "ops@totalhealth.supply";
  const envDefaults = await staff.query(api.formSubmissions.settings, {});
  expect(envDefaults[0]?.recipients).toEqual(["ops@totalhealth.supply"]);

  // Settings validation refusals.
  expect(
    await refusedCode(
      t.mutation(internal.intake.saveSettings, {
        actor: actorA,
        kind: "quote",
        recipients: [],
        confirm: true,
      }),
    ),
  ).toBe("recipients_required");

  expect(
    await refusedCode(
      t.mutation(internal.intake.saveSettings, {
        actor: actorA,
        kind: "quote",
        recipients: ["not-an-email"],
        confirm: true,
      }),
    ),
  ).toBe("invalid_email");

  expect(
    await refusedCode(
      t.mutation(internal.intake.saveSettings, {
        actor: actorA,
        kind: "quote",
        recipients: ["   "],
        confirm: true,
      }),
    ),
  ).toBe("invalid_email");

  expect(
    await refusedCode(
      t.mutation(internal.intake.saveSettings, {
        actor: actorA,
        kind: "quote",
        recipients: Array.from({ length: 11 }, (_, idx) => `u${idx}@ths.example`),
        confirm: true,
      }),
    ),
  ).toBe("too_many_recipients");

  // Save trims, lowercases, dedupes preserving order, and allows 10 unique addresses.
  const saved = await t.mutation(internal.intake.saveSettings, {
    actor: actorA,
    kind: "quote",
    recipients: [
      " Sales@TotalHealth.Supply ",
      "sales@totalhealth.supply",
      "desk@totalhealth.supply",
    ],
    confirm: false,
  });
  expect(saved.recipients).toEqual([
    "sales@totalhealth.supply",
    "desk@totalhealth.supply",
  ]);
  expect(saved.confirm).toBe(false);

  // Retry with equivalent input converges without bumping updatedAt/updatedBy.
  vi.advanceTimersByTime(5_000);
  const retried = await t.mutation(internal.intake.saveSettings, {
    actor: actorB,
    kind: "quote",
    recipients: ["SALES@totalhealth.supply", "  desk@totalhealth.supply  "],
    confirm: false,
  });
  expect(retried).toEqual(saved);

  // Read back all 4 kinds: quote is non-default, others remain default.
  const afterSave = await staff.query(api.formSubmissions.settings, {});
  const quoteRow = afterSave.find((row) => row.kind === "quote");
  const contactRow = afterSave.find((row) => row.kind === "contact");
  expect(quoteRow).toEqual({
    kind: "quote",
    recipients: ["sales@totalhealth.supply", "desk@totalhealth.supply"],
    confirm: false,
    isDefault: false,
    updatedAt: saved.updatedAt,
    updatedBy: actorA.userId,
  });
  expect(contactRow?.isDefault).toBe(true);

  // Staff notice uses configured recipients for quote, fallback for contact, and WMS_URL only when set.
  process.env.SENDGRID_API_KEY = "sg-key";
  process.env.CONTACT_EMAIL_FROM = "noreply@totalhealth.supply";
  const payloads: Array<{
    personalizations: Array<{ to: Array<{ email: string }> }>;
    content: Array<{ value: string }>;
  }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_input, init) => {
    payloads.push(JSON.parse(String(init?.body)));
    return new Response("", { status: 202 });
  };
  try {
    const qId = await record(t, quoteFixture, 40, { providerConfigured: true });
    const cId = await record(t, contactFixture, 41, { providerConfigured: true });

    // Without WMS_URL: no WMS link.
    delete process.env.WMS_URL;
    await t.action(internal.intake.notify, { id: qId });
    expect(payloads[0]?.personalizations[0]?.to).toEqual([
      { email: "sales@totalhealth.supply" },
      { email: "desk@totalhealth.supply" },
    ]);
    expect(payloads[0]?.content[0]?.value).not.toContain("/intake/");

    // With WMS_URL (including trailing slash): includes clean link.
    process.env.WMS_URL = "https://wms.totalhealth.supply/";
    await t.action(internal.intake.notify, { id: cId });
    expect(payloads[1]?.personalizations[0]?.to).toEqual([
      { email: "ops@totalhealth.supply" },
    ]);
    expect(payloads[1]?.content[0]?.value).toContain(
      `https://wms.totalhealth.supply/intake/${cId}`,
    );
    expect(payloads[1]?.content[0]?.value).not.toContain("//intake/");
  } finally {
    globalThis.fetch = originalFetch;
  }

  // Pure intakeMail helper also includes WMS link only when wmsUrl is set.
  const parsedQuote = parseIntake(quoteFixture);
  if (!parsedQuote.ok) throw new Error("expected quote");
  expect(intakeMail(parsedQuote.intake, "r10").text).not.toContain("/intake/");
  expect(
    intakeMail(parsedQuote.intake, "r10", {
      wmsUrl: "https://wms.totalhealth.supply/",
    }).text,
  ).toContain("https://wms.totalhealth.supply/intake/r10");
});

test("confirmation cooldown, settings toggle, send state machine, and zero submitted text leakage", async () => {
  vi.useFakeTimers();
  const t = convexTest(schema, modules);
  process.env.SENDGRID_API_KEY = "sg-key";
  process.env.CONTACT_EMAIL_FROM = "noreply@totalhealth.supply";

  // Configure quote with two recipients (confirm: true) and individual with confirm: false.
  await t.mutation(internal.intake.saveSettings, {
    actor: actorA,
    kind: "quote",
    recipients: ["sales@totalhealth.supply", "backup@totalhealth.supply"],
    confirm: true,
  });
  await t.mutation(internal.intake.saveSettings, {
    actor: actorA,
    kind: "individual",
    recipients: ["care@totalhealth.supply"],
    confirm: false,
  });

  // First submission from ada@example.com -> pending.
  const r1 = await record(t, contactFixture, 50, {
    providerConfigured: true,
    now: baseNow,
  });
  expect(
    (await t.run((ctx) => ctx.db.get(r1)))?.confirmation,
  ).toBe("pending");

  // Second submission from same email within the hour (even different kind) -> skipped.
  const r2 = await record(
    t,
    { ...quoteFixture, email: "ADA@example.com" },
    51,
    { providerConfigured: true, now: baseNow + 3_599_999 },
  );
  expect(
    (await t.run((ctx) => ctx.db.get(r2)))?.confirmation,
  ).toBe("skipped");

  // Different email within the same hour -> pending.
  const rOther = await record(t, quoteFixture, 52, {
    providerConfigured: true,
    now: baseNow + 10_000,
  });
  expect(
    (await t.run((ctx) => ctx.db.get(rOther)))?.confirmation,
  ).toBe("pending");

  // Individual form has confirm: false -> skipped even for a fresh email.
  const rDisabled = await record(t, individualFixture, 53, {
    providerConfigured: true,
    now: baseNow + 20_000,
  });
  expect(
    (await t.run((ctx) => ctx.db.get(rDisabled)))?.confirmation,
  ).toBe("skipped");

  // Same email one full hour later -> pending again.
  const rAfterHour = await record(t, contactFixture, 54, {
    providerConfigured: true,
    now: baseNow + 3_600_000,
  });
  expect(
    (await t.run((ctx) => ctx.db.get(rAfterHour)))?.confirmation,
  ).toBe("pending");

  // Exercise sendConfirmation: 202 -> sent, 400 -> rejected, network error -> unknown, never sends twice.
  const payloads: Array<{
    personalizations: Array<{ to: Array<{ email: string }> }>;
    from: { email: string };
    reply_to?: { email: string };
    subject: string;
    content: Array<{ value: string }>;
  }> = [];
  let callIndex = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_input, init) => {
    payloads.push(JSON.parse(String(init?.body)));
    callIndex += 1;
    if (callIndex === 1) return new Response("", { status: 202 });
    if (callIndex === 2) return new Response("", { status: 400 });
    throw new Error("timeout");
  };
  try {
    // rOther (quote) -> sent, Reply-To is quote's first configured recipient.
    await t.action(internal.intake.sendConfirmation, { id: rOther });
    expect((await t.run((ctx) => ctx.db.get(rOther)))?.confirmation).toBe("sent");
    expect(payloads[0]).toMatchObject({
      personalizations: [{ to: [{ email: "grace@harbor.example" }] }],
      from: { email: "noreply@totalhealth.supply" },
      reply_to: { email: "sales@totalhealth.supply" },
      subject: "We received your pricing request",
    });

    // A follow-up within the hour after `sent` is skipped.
    const rAfterSent = await record(t, quoteFixture, 56, {
      providerConfigured: true,
      now: baseNow + 25_000,
    });
    expect(
      (await t.run((ctx) => ctx.db.get(rAfterSent)))?.confirmation,
    ).toBe("skipped");

    // A follow-up within the hour while an earlier confirmation is `sending` is also skipped.
    const rSending = await record(
      t,
      { ...contactFixture, email: "sending@example.com" },
      57,
      { providerConfigured: true, now: baseNow + 26_000 },
    );
    const claimSending = await t.mutation(internal.intake.claimConfirmation, {
      id: rSending,
    });
    expect(claimSending.claimed).toBe(true);
    const rWhileSending = await record(
      t,
      { ...contactFixture, email: "sending@example.com" },
      58,
      { providerConfigured: true, now: baseNow + 27_000 },
    );
    expect(
      (await t.run((ctx) => ctx.db.get(rWhileSending)))?.confirmation,
    ).toBe("skipped");

    // Re-running sendConfirmation never sends a second time.
    await t.action(internal.intake.sendConfirmation, { id: rOther });
    expect(callIndex).toBe(1);

    // r1 (contact, default settings) -> rejected (400), Reply-To falls back to default recipient.
    await t.action(internal.intake.sendConfirmation, { id: r1 });
    expect((await t.run((ctx) => ctx.db.get(r1)))?.confirmation).toBe("rejected");
    expect(payloads[1]?.reply_to).toEqual({
      email: "customercare@totalhealth.supply",
    });

    // Because r1 is now rejected (not sent/sending/pending), another submission from ada within the hour gets pending.
    const rAfterReject = await record(t, contactFixture, 55, {
      providerConfigured: true,
      now: baseNow + 30_000,
    });
    expect(
      (await t.run((ctx) => ctx.db.get(rAfterReject)))?.confirmation,
    ).toBe("pending");

    // rAfterHour -> network error -> unknown, never retries on second call.
    await t.action(internal.intake.sendConfirmation, { id: rAfterHour });
    expect((await t.run((ctx) => ctx.db.get(rAfterHour)))?.confirmation).toBe(
      "unknown",
    );
    await t.action(internal.intake.sendConfirmation, { id: rAfterHour });
    expect(callIndex).toBe(3);

    // Skipped row never sends.
    await t.action(internal.intake.sendConfirmation, { id: r2 });
    expect(callIndex).toBe(3);
  } finally {
    globalThis.fetch = originalFetch;
  }

  // Pure confirmationMail contains required elements and NONE of the submitted text fields.
  const sentinels = [
    "SENTINEL_NAME_ADA",
    "SENTINEL_COMPANY_NORTH",
    "SENTINEL_SUBJECT_STANDING",
    "SENTINEL_MESSAGE_BODY_TEXT",
    "SENTINEL_QUOTE_NAME",
    "SENTINEL_PRACTICE_CTX",
    "SENTINEL_PRODUCT_CTX",
    "SENTINEL_QUOTE_MESSAGE",
    "SENTINEL_GLOVES_LINE",
    "Harbor Clinic",
    "SENTINEL_FIRST_CLARA",
    "SENTINEL_LAST_BARTON",
    "SENTINEL_INDIVIDUAL_MSG",
    "Pacific Medical Supply",
    "SENTINEL_BIZ_TYPE",
    "SENTINEL_STREET_400",
    "SENTINEL_APPLICANT_JORDAN",
    "SENTINEL_BANK_NAME",
    "SENTINEL_TRADE_REF",
    "SENTINEL_CREDIT_NOTES",
    "ada@example.com",
    "grace@harbor.example",
  ];
  for (const kind of INTAKE_KINDS) {
    const mail = confirmationMail(kind, "ref_999", baseNow);
    const meta = INTAKE_FORM_META[kind];
    expect(mail.subject).toBe(`We received your ${meta.singularLabel.toLowerCase()}`);
    expect(mail.text).toContain("ref_999");
    expect(mail.text).toContain("November 14, 2023 at 2:13 PM PST");
    expect(mail.text).toContain(meta.confirmationNext);
    expect(mail.text).toContain(meta.receiptDisclaimer.trim());
    expect(mail.text).toContain("Reply to this email to reach our team.");
    const combined = `${mail.subject}\n${mail.text}`;
    for (const sentinel of sentinels) {
      expect(combined, `${kind} leaked ${sentinel}`).not.toContain(sentinel);
    }
  }
});

test("knownAs matches storefront customer, linked clients, company-key clients (deduped), and capped earlier submissions", async () => {
  const t = convexTest(schema, modules);
  const staff = t.withIdentity(staffAIdentity);

  const ids = await t.run(async (ctx) => {
    const clientLinkedId = await ctx.db.insert("clients", {
      slug: "bright-dental",
      name: "Bright Dental",
      status: "active",
      listsOtc: true,
      listsProviderOnly: true,
      hideSupplierIdentity: false,
    });
    const clientCompanyId = await ctx.db.insert("clients", {
      slug: "harbor-clinic",
      name: "Harbor Clinic",
      status: "active",
      listsOtc: true,
      listsProviderOnly: true,
      hideSupplierIdentity: false,
    });
    const clientRemovedId = await ctx.db.insert("clients", {
      slug: "old-clinic",
      name: "Old Clinic",
      status: "active",
      listsOtc: true,
      listsProviderOnly: false,
      hideSupplierIdentity: false,
    });
    const storefrontId = await ctx.db.insert("storefronts", {
      slug: "ths",
      name: "Total Health Supply",
      clientId: clientLinkedId,
      status: "active",
    });
    const customerId = await ctx.db.insert("storefrontCustomers", {
      storefrontId,
      clerkUserId: "user_grace",
      email: "grace@harbor.example",
      firstName: "Grace",
      lastName: "Hopper",
      ordersCount: 2,
      totalSpent: 420,
    });
    // Linked to Bright Dental and Harbor Clinic; removed from Old Clinic.
    await ctx.db.insert("clientUserLinks", {
      email: "grace@harbor.example",
      clientId: clientLinkedId,
      status: { kind: "linked", at: 1, by: actorA.userId, via: "staff" },
    });
    await ctx.db.insert("clientUserLinks", {
      email: "grace@harbor.example",
      clientId: clientRemovedId,
      status: { kind: "removed", at: 2, by: actorA.userId },
    });
    // Company key match on Harbor Clinic (quote organization is "Harbor Clinic, LLC" -> key "harborclinic").
    await ctx.db.insert("clientCompanyNames", {
      key: "harborclinic",
      name: "Harbor Clinic",
      clientId: clientCompanyId,
    });
    // Credit application company key match on Pacific Medical Supply Inc -> key "pacificmedicalsupply".
    const clientCreditId = await ctx.db.insert("clients", {
      slug: "pacific-medical",
      name: "Pacific Medical Supply",
      status: "active",
      listsOtc: true,
      listsProviderOnly: true,
      hideSupplierIdentity: false,
    });
    await ctx.db.insert("clientCompanyNames", {
      key: "pacificmedicalsupply",
      name: "Pacific Medical Supply, Inc.",
      clientId: clientCreditId,
    });
    return {
      clientLinkedId,
      clientCompanyId,
      clientCreditId,
      customerId,
    };
  });

  // Record 12 submissions for grace@harbor.example; close one so earlier reflects stages accurately.
  const graceIds: Id<"intakeRequests">[] = [];
  for (let i = 0; i < 12; i += 1) {
    graceIds.push(await record(t, quoteFixture, 60 + i));
  }
  await t.mutation(internal.intake.close, {
    actor: actorA,
    receiptId: graceIds[10]!,
    outcome: { kind: "quoted" },
  });

  const latestId = graceIds[11]!;
  const detail = await staff.query(api.formSubmissions.detail, {
    receiptId: latestId,
  });
  expect(detail?.knownAs.user).toEqual({
    id: ids.customerId,
    name: "Grace Hopper",
    email: "grace@harbor.example",
  });
  expect(detail?.knownAs.clients).toEqual([
    { id: ids.clientLinkedId, name: "Bright Dental", via: "user" },
    { id: ids.clientCompanyId, name: "Harbor Clinic", via: "company" },
  ]);
  // Earlier excludes latestId, is newest first, and caps at 10.
  expect(detail?.knownAs.earlier).toHaveLength(10);
  expect(detail?.knownAs.earlier.map((e) => e.receiptId)).toEqual(
    graceIds.slice(1, 11).reverse(),
  );
  expect(detail?.knownAs.earlier[0]?.stage).toBe("closed");
  expect(detail?.knownAs.earlier[1]?.stage).toBe("new");

  // Linking grace directly to Harbor Clinic deduplicates (prefers via: "user").
  await t.run(async (ctx) => {
    await ctx.db.insert("clientUserLinks", {
      email: "grace@harbor.example",
      clientId: ids.clientCompanyId,
      status: { kind: "linked", at: 3, by: actorA.userId, via: "invite" },
    });
  });
  const dedupedDetail = await staff.query(api.formSubmissions.detail, {
    receiptId: latestId,
  });
  expect(dedupedDetail?.knownAs.clients).toEqual([
    { id: ids.clientLinkedId, name: "Bright Dental", via: "user" },
    { id: ids.clientCompanyId, name: "Harbor Clinic", via: "user" },
  ]);

  // Credit application also matches via company key on businessName.
  const creditId = await record(t, creditFixture, 90);
  const creditDetail = await staff.query(api.formSubmissions.detail, {
    receiptId: creditId,
  });
  expect(creditDetail?.knownAs.user).toBeNull();
  expect(creditDetail?.knownAs.clients).toEqual([
    { id: ids.clientCreditId, name: "Pacific Medical Supply", via: "company" },
  ]);
  expect(creditDetail?.knownAs.earlier).toEqual([]);
});

test("backfillIntake populates work and email on legacy rows, preserves confirmation absence, and recomputes counts idempotently", async () => {
  const t = convexTest(schema, modules);
  const staff = t.withIdentity(staffAIdentity);

  const parsedContact = parseIntake(contactFixture);
  const parsedQuote = parseIntake(quoteFixture);
  if (!parsedContact.ok || !parsedQuote.ok) throw new Error("expected fixtures");

  const legacyIds = await t.run(async (ctx) => {
    const legacyContact = await ctx.db.insert("intakeRequests", {
      attemptId: attempt(100),
      digest: "11".repeat(32),
      canonical: parsedContact.canonical,
      kind: "contact",
      notice: "accepted",
      recordedAt: baseNow + 1_000,
      rateKey,
      label: "Legacy contact",
    });
    const legacyQuote = await ctx.db.insert("intakeRequests", {
      attemptId: attempt(101),
      digest: "22".repeat(32),
      canonical: parsedQuote.canonical,
      kind: "quote",
      notice: "unconfigured",
      recordedAt: baseNow + 2_000,
      rateKey,
      label: "Legacy quote",
    });
    const alreadyOpen = await ctx.db.insert("intakeRequests", {
      attemptId: attempt(102),
      digest: "33".repeat(32),
      canonical: parsedContact.canonical,
      kind: "contact",
      notice: "accepted",
      recordedAt: baseNow + 3_000,
      rateKey,
      label: "Already open",
      work: { stage: "open", owner: actorA.userId, since: baseNow + 3_500 },
      email: "ada@example.com",
    });
    const corrupt = await ctx.db.insert("intakeRequests", {
      attemptId: attempt(103),
      digest: "44".repeat(32),
      canonical: "{corrupt",
      kind: "individual",
      notice: "unknown",
      recordedAt: baseNow + 4_000,
      rateKey,
      label: "Corrupt legacy",
    });
    return { legacyContact, legacyQuote, alreadyOpen, corrupt };
  });

  // Dry run reports what would change without mutating rows or counts.
  const dry = await t.mutation(internal.migrations.backfillIntake, {});
  expect(dry.dryRun).toBe(true);
  expect(dry.tally).toEqual({
    scanned: 4,
    patchedWork: 3,
    patchedEmail: 2,
    corrupt: 1,
  });
  expect(dry.counts).toBeNull();
  expect((await t.run((ctx) => ctx.db.get(legacyIds.legacyContact)))?.work).toBeUndefined();

  // Real run patches missing work & email, keeps confirmation absent, and recomputes queueCounts.
  const live = await t.mutation(internal.migrations.backfillIntake, {
    dryRun: false,
  });
  expect(live.isDone).toBe(true);
  expect(live.counts).toEqual({
    contact: 1,
    quote: 1,
    individual: 1,
    credit_application: 0,
  });

  const cRow = await t.run((ctx) => ctx.db.get(legacyIds.legacyContact));
  expect(cRow?.work).toEqual({ stage: "new" });
  expect(cRow?.email).toBe("ada@example.com");
  expect(cRow?.confirmation).toBeUndefined();

  const qRow = await t.run((ctx) => ctx.db.get(legacyIds.legacyQuote));
  expect(qRow?.work).toEqual({ stage: "new" });
  expect(qRow?.email).toBe("grace@harbor.example");
  expect(qRow?.confirmation).toBeUndefined();

  const openRow = await t.run((ctx) => ctx.db.get(legacyIds.alreadyOpen));
  expect(openRow?.work).toEqual({
    stage: "open",
    owner: actorA.userId,
    since: baseNow + 3_500,
  });

  expect(await staff.query(api.formSubmissions.counts, {})).toEqual({
    new: { contact: 1, quote: 1, individual: 1, credit_application: 0 },
    newTotal: 3,
  });

  // Idempotent second run patches nothing and keeps exact counts.
  const second = await t.mutation(internal.migrations.backfillIntake, {
    dryRun: false,
  });
  expect(second.tally).toEqual({
    scanned: 4,
    patchedWork: 0,
    patchedEmail: 0,
    corrupt: 1,
  });
  expect(second.counts).toEqual(live.counts);
});

test("/wms/command routes intake commands and surfaces refusal codes as 422", async () => {
  const t = convexTest(schema, modules);
  process.env.WMS_COMMAND_BEARER = "wms-secret";
  const receiptId = await record(t, contactFixture, 110);

  const post = (command: string, args: Record<string, unknown>) =>
    t.fetch("/wms/command", {
      method: "POST",
      headers: {
        authorization: "Bearer wms-secret",
        "content-type": "application/json",
      },
      body: JSON.stringify({ command, actor: actorA, args }),
    });

  expect((await post("intake.take", { receiptId })).status).toBe(200);
  expect((await post("intake.note", { receiptId, text: "Called back" })).status).toBe(200);

  const disallowed = await post("intake.close", {
    receiptId,
    outcome: { kind: "quoted" },
  });
  expect(disallowed.status).toBe(422);
  expect(await disallowed.json()).toMatchObject({
    ok: false,
    error: { code: "outcome_not_allowed" },
  });

  expect(
    (await post("intake.close", { receiptId, outcome: { kind: "answered" } })).status,
  ).toBe(200);
  expect((await post("intake.reopen", { receiptId })).status).toBe(200);
  expect(
    (
      await post("intake.saveSettings", {
        kind: "contact",
        recipients: ["care@totalhealth.supply"],
        confirm: true,
      })
    ).status,
  ).toBe(200);
});
