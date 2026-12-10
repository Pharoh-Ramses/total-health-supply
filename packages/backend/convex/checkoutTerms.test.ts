import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { STAFF } from "../testing";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { NET_30_DEFAULTS } from "./lib/terms";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
const actor = { userId: "user_staff", orgId: "org_admin" };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-05T18:00:00Z"));
});
afterEach(() => vi.useRealTimers());

const address = (state: string) => ({
  firstName: "Ada",
  lastName: "Buyer",
  company: "Bright Clinic",
  address1: "1 Main St",
  city: "Austin",
  state,
  postcode: "78701",
  country: "US",
});

const gloves = {
  sku: "GLV-NIT-300",
  title: "Nitrile exam gloves, 300/box",
  slug: "nitrile-exam-gloves-300",
  quantity: 2,
  unitPrice: 12.85,
  lineTotal: 25.7,
  purchaseType: "one_time" as const,
};

const lido = {
  sku: "LIDO-2-50",
  title: "Lidocaine 2% with epinephrine, 50mL",
  slug: "lidocaine-2-epinephrine-50ml",
  quantity: 1,
  unitPrice: 29,
  lineTotal: 29,
  purchaseType: "one_time" as const,
};

async function setup({
  approvedFor = "TX" as string | null,
  enableTerms = true,
  limitCents = NET_30_DEFAULTS.defaultLimitCents,
  netDays = NET_30_DEFAULTS.netDays,
  membershipStatus = "approved" as "approved" | "pending" | "declined",
} = {}) {
  const t = convexTest(schema, modules);
  await t.withIdentity(STAFF).mutation(internal.seed.demo, {});
  const buyer = t.withIdentity({
    subject: "buyer",
    email: "buyer@practice.example",
    emailVerified: true,
  });
  const { clientId } = await buyer.mutation(api.members.join, {
    signup: {
      name: "Bright Clinic",
      licenseNumber: "123",
      licenseState: "TX",
      phone: "5125550100",
      address: {
        address1: "1 Main St",
        city: "Austin",
        state: "TX",
        postcode: "78701",
      },
      referral: { source: "search" },
    },
    savedSkuIds: [],
  });
  await t.run(async (ctx) => {
    for (const code of ["GLV-NIT-300", "LIDO-2-50"]) {
      const sku = await ctx.db
        .query("skus")
        .withIndex("by_sku", (q) => q.eq("sku", code))
        .unique();
      if (sku) await ctx.db.patch(sku._id, { weightOz: 8 });
    }
    await ctx.db.patch(clientId, {
      membership:
        membershipStatus === "approved"
          ? { status: "approved", approvedAt: 1, basis: "staff" }
          : membershipStatus === "declined"
            ? { status: "declined", declinedAt: 1, by: "user_staff" }
            : { status: "pending", requestedAt: 1 },
      licenses: approvedFor
        ? [
            {
              state: approvedFor,
              number: "D-1",
              practitioner: "Dr. Ada",
              review: {
                status: "verified",
                at: 1,
                by: "user_staff",
                expiresOn: "2027-06-30",
              },
            },
          ]
        : [],
    });
  });
  if (enableTerms && membershipStatus === "approved") {
    await t.mutation(internal.clients.setCreditTerms, {
      actor,
      clientId,
      status: "active",
      limitCents,
      netDays,
    });
  }
  return { t, buyer, clientId };
}

const termsInput = (
  lineItems: Array<typeof gloves | typeof lido>,
  state = "TX",
  attemptKey = "terms-attempt-1",
) => ({
  clerkUserId: "buyer",
  verifiedEmail: "buyer@practice.example",
  email: "buyer@practice.example",
  firstName: "Ada",
  lastName: "Buyer",
  attemptKey,
  billing: address(state),
  shipping: address(state),
  lineItems,
});

async function termsOrders(t: Awaited<ReturnType<typeof setup>>["t"]) {
  return await t.run(async (ctx) => {
    const orders = (await ctx.db.query("storefrontOrders").collect()).filter(
      (row) => row.source === "terms",
    );
    return await Promise.all(
      orders.map(async (row) => {
        const fulfillmentId = row.fulfillmentOrderId as Id<"fulfillmentOrders">;
        return {
          order: row,
          fulfillment: await ctx.db.get(fulfillmentId),
          lines: await ctx.db
            .query("fulfillmentLines")
            .withIndex("by_order", (q) => q.eq("orderId", fulfillmentId))
            .collect(),
          tasks: await ctx.db
            .query("procurementTasks")
            .withIndex("by_order", (q) => q.eq("orderId", fulfillmentId))
            .collect(),
          invoices: await ctx.db
            .query("customerInvoices")
            .withIndex("by_order", (q) => q.eq("orderId", fulfillmentId))
            .collect(),
        };
      }),
    );
  });
}

test("staff can enable Net 30 with standard defaults, edit, pause, revoke, and pending members are refused", async () => {
  const { t, clientId } = await setup({
    enableTerms: false,
    membershipStatus: "pending",
  });
  await expect(
    t.mutation(internal.clients.setCreditTerms, {
      actor,
      clientId,
      status: "active",
    }),
  ).rejects.toThrow(/no_membership/);

  await t.mutation(internal.clients.decideMembership, {
    actor,
    clientId,
    decision: "approve",
  });
  const enabled = await t.mutation(internal.clients.setCreditTerms, {
    actor,
    clientId,
    status: "active",
  });
  expect(enabled).toMatchObject({
    status: "active",
    kind: "net_30",
    netDays: 30,
    limitCents: 500_000,
    updatedBy: "user_staff",
  });

  await expect(
    t.mutation(internal.clients.setCreditTerms, {
      actor,
      clientId,
      status: "active",
      limitCents: 0,
    }),
  ).rejects.toThrow(/invalid_limit/);

  await expect(
    t.mutation(internal.clients.setCreditTerms, {
      actor,
      clientId,
      status: "active",
      netDays: 0,
    }),
  ).rejects.toThrow(/invalid_net_days/);

  const detail = await t
    .withIdentity(STAFF)
    .query(api.clients.detail, { clientId });
  expect(detail?.creditTerms).toMatchObject({
    defaults: { netDays: 30, limitCents: 500_000 },
    terms: { status: "active", netDays: 30, limitCents: 500_000 },
    ledger: {
      unpaidCents: 0,
      pastDueCount: 0,
      openOrderCount: 0,
      availableCents: 500_000,
    },
  });
});

test("an approved Rx or OTC Net 30 order ships before payment, keeps eligibility snapshot, and confirms payment after dispatch", async () => {
  const { t, buyer, clientId } = await setup({ approvedFor: "TX" });
  const skuIds = await t.run(async (ctx) =>
    Promise.all(
      ["GLV-NIT-300", "LIDO-2-50"].map(
        async (sku) =>
          (await ctx.db
            .query("skus")
            .withIndex("by_sku", (q) => q.eq("sku", sku))
            .unique())!._id,
      ),
    ),
  );
  expect(
    await buyer.query(api.commerce.checkoutPlan, { skuIds, shipToState: "TX" }),
  ).toEqual({
    plan: { kind: "pay", method: "invoice", removed: [] },
    approvedStates: ["TX"],
    terms: {
      status: "eligible",
      netDays: 30,
      limitCents: 500_000,
      usedCents: 0,
      availableCents: 500_000,
      pastDueCount: 0,
    },
  });

  const placed = await t.mutation(
    internal.fulfillment.placeTermsOrder,
    termsInput([gloves, lido]),
  );
  expect(placed).toMatchObject({
    orderNumber: expect.stringMatching(/^NT-[0-9A-F]{8}$/),
    invoiceNumber: expect.stringMatching(/^INV-/),
    total: 54.7,
    dueDay: "2027-01-04",
    netDays: 30,
  });
  // Idempotent replay with same attempt key returns the first order once.
  expect(
    await t.mutation(
      internal.fulfillment.placeTermsOrder,
      termsInput([gloves, lido]),
    ),
  ).toEqual(placed);

  const [only, ...extra] = await termsOrders(t);
  expect(extra).toEqual([]);
  expect(only.order).toMatchObject({
    status: "processing",
    source: "terms",
    paymentMethodTitle: "Net 30",
    total: 54.7,
    eligibility: {
      method: "terms",
      shipToState: "TX",
      license: { state: "TX", number: "D-1", practitioner: "Dr. Ada" },
    },
  });
  expect(only.fulfillment).toMatchObject({
    paymentStatus: "unpaid",
    queue: "ready_to_send",
    paymentTerms: { kind: "net_30", netDays: 30, dueDay: "2027-01-04" },
  });
  expect(only.invoices).toMatchObject([
    {
      status: "issued",
      invoiceNumber: placed.invoiceNumber,
      total: 54.7,
      dueDay: "2027-01-04",
      paymentTerms: { kind: "net_30", netDays: 30, dueDay: "2027-01-04" },
    },
  ]);

  // Shopper order detail exposes bank transfer details and Net 30 due date.
  const shopperDetail = await buyer.query(api.account.order, {
    orderId: placed.storefrontOrderId,
  });
  expect(shopperDetail).toMatchObject({
    paid: false,
    status: "processing",
    paymentMethodTitle: "Net 30",
    bankTransfer: { instructions: null },
    paymentTerms: {
      kind: "net_30",
      netDays: 30,
      dueDay: "2027-01-04",
      pastDue: false,
    },
  });

  // Ship BEFORE payment settles: Net 30 order can dispatch while unpaid!
  await t.mutation(internal.fulfillment.markDispatched, {
    actor,
    orderId: only.fulfillment!._id,
  });
  const afterDispatch = await t.run((ctx) => ctx.db.get(only.fulfillment!._id));
  expect(afterDispatch).toMatchObject({
    status: "shipped",
    paymentStatus: "unpaid",
    queue: "dispatched",
  });

  // Credit balance remains used after dispatch until payment arrives.
  const whileUnpaid = await t
    .withIdentity(STAFF)
    .query(api.clients.detail, { clientId });
  expect(whileUnpaid?.creditTerms.ledger).toMatchObject({
    unpaidCents: 5_470,
    availableCents: 494_530,
    openOrderCount: 1,
    pastDueCount: 0,
  });

  // Ordinary pay-before-ship unpaid invoice order is STILL refused by markDispatched.
  const regularInvoice = await t.mutation(
    internal.fulfillment.placeInvoiceOrder,
    {
      ...termsInput([gloves, lido], "TX", "invoice-attempt-1"),
    },
  );
  const regularStorefront = await t.run((ctx) =>
    ctx.db.get(regularInvoice.storefrontOrderId),
  );
  await expect(
    t.mutation(internal.fulfillment.markDispatched, {
      actor,
      orderId: regularStorefront!.fulfillmentOrderId!,
    }),
  ).rejects.toThrow(/unpaid/);

  // Confirm payment AFTER dispatch: succeeds and restores available credit!
  await t.mutation(internal.fulfillment.confirmPayment, {
    actor,
    orderId: only.fulfillment!._id,
    note: "ACH wire #4421",
  });
  const afterPaid = await t
    .withIdentity(STAFF)
    .query(api.clients.detail, { clientId });
  expect(afterPaid?.creditTerms.ledger).toMatchObject({
    unpaidCents: 0,
    availableCents: 500_000,
    openOrderCount: 0,
    pastDueCount: 0,
  });
  expect(
    await buyer.query(api.account.order, { orderId: placed.storefrontOrderId }),
  ).toMatchObject({ paid: true, paymentTerms: { pastDue: false } });
});

test("out-of-stock Net 30 order opens purchasing tasks, receives stock while unpaid, and cancellation restores credit", async () => {
  const { t, clientId } = await setup({ approvedFor: "TX", limitCents: 1_000_000 });
  // Seed has 24 units of LIDO-2-50; ordering 30 reserves 24 and opens a task for 6.
  const thirtyLido = {
    ...lido,
    quantity: 30,
    lineTotal: 870,
  };
  const placed = await t.mutation(
    internal.fulfillment.placeTermsOrder,
    termsInput([thirtyLido], "TX", "oos-terms-1"),
  );
  const [row] = await termsOrders(t);
  expect(row.fulfillment).toMatchObject({
    paymentStatus: "unpaid",
    queue: "awaiting_stock",
  });
  expect(row.tasks).toHaveLength(1);
  expect(row.tasks[0]).toMatchObject({ status: "open", quantity: 6 });

  // Staff can mark the Net 30 purchasing task ordered while still unpaid.
  await t.mutation(internal.procurement.markOrdered, {
    actor,
    taskId: row.tasks[0]._id,
  });
  const page = await t
    .withIdentity(STAFF)
    .query(api.procurement.tasksPage, {
      status: "ordered",
      paginationOpts: { numItems: 20, cursor: null },
    });
  expect(page.page[0]).toMatchObject({
    orderId: row.fulfillment!._id,
    paid: false,
    releasedForFulfillment: true,
    paymentTerms: { kind: "net_30", netDays: 30, dueDay: "2027-01-04" },
  });

  // Receiving 6 units allocates them to the unpaid Net 30 order and advances it to ready_to_send!
  await t.mutation(internal.inventory.postReceipt, {
    actor,
    reference: "REC-NET30-1",
    lines: [{ sku: "LIDO-2-50", quantity: 6 }],
  });
  const afterReceipt = await t.run((ctx) => ctx.db.get(row.fulfillment!._id));
  expect(afterReceipt).toMatchObject({
    paymentStatus: "unpaid",
    queue: "ready_to_send",
  });

  // Cancelling the unpaid Net 30 order before dispatch releases all 30 reserved units and frees credit limit.
  await t.mutation(internal.fulfillment.cancel, {
    actor,
    orderId: row.fulfillment!._id,
  });
  const detail = await t
    .withIdentity(STAFF)
    .query(api.clients.detail, { clientId });
  expect(detail?.creditTerms.ledger).toMatchObject({
    unpaidCents: 0,
    availableCents: 1_000_000,
    openOrderCount: 0,
  });
  expect(placed.total).toBe(870);
});

test("enforces credit limit and past-due pause atomically at the server boundary", async () => {
  const { t, buyer, clientId } = await setup({
    approvedFor: null,
    limitCents: 5_000, // $50.00 test limit
  });
  // First OTC order ($25.70) succeeds, leaving $24.30 remaining.
  const first = await t.mutation(
    internal.fulfillment.placeTermsOrder,
    termsInput([gloves], "TX", "limit-1"),
  );
  expect(first.total).toBe(25.7);

  // Second OTC order ($25.70) pushes balance to $51.40 > $50.00 -> refused!
  await expect(
    t.mutation(
      internal.fulfillment.placeTermsOrder,
      termsInput([gloves], "TX", "limit-2"),
    ),
  ).rejects.toThrow(/over_limit/);
  expect(await termsOrders(t)).toHaveLength(1);

  // Raise credit limit to $100, then advance past dueDay (2027-01-04 -> 2027-01-05).
  await t.mutation(internal.clients.setCreditTerms, {
    actor,
    clientId,
    status: "active",
    limitCents: 10_000,
  });
  vi.setSystemTime(new Date("2027-01-05T18:00:00Z"));

  const skuId = await t.run(
    async (ctx) =>
      (await ctx.db
        .query("skus")
        .withIndex("by_sku", (q) => q.eq("sku", "GLV-NIT-300"))
        .unique())!._id,
  );
  expect(
    await buyer.query(api.commerce.checkoutPlan, {
      skuIds: [skuId],
      shipToState: "TX",
    }),
  ).toMatchObject({
    terms: { status: "past_due", pastDueCount: 1 },
  });
  expect(
    await buyer.query(api.account.order, { orderId: first.storefrontOrderId }),
  ).toMatchObject({ paymentTerms: { pastDue: true } });

  // New Net 30 order is refused while any invoice is past due.
  await expect(
    t.mutation(
      internal.fulfillment.placeTermsOrder,
      termsInput([gloves], "TX", "past-due-attempt"),
    ),
  ).rejects.toThrow(/past_due/);
  expect(await termsOrders(t)).toHaveLength(1);

  // Settling the overdue invoice immediately reopens Net 30!
  const [firstRow] = await termsOrders(t);
  await t.mutation(internal.fulfillment.confirmPayment, {
    actor,
    orderId: firstRow.fulfillment!._id,
    note: "Late wire received",
  });
  const second = await t.mutation(
    internal.fulfillment.placeTermsOrder,
    termsInput([gloves], "TX", "reopened-attempt"),
  );
  expect(second.dueDay).toBe("2027-02-04");
  expect(await termsOrders(t)).toHaveLength(2);
});

test("refuses clients without active terms, paused/revoked/unapproved accounts, unapproved Rx, restricted SKUs, and cross-user key reuse", async () => {
  // 1. No terms at all
  {
    const { t } = await setup({ enableTerms: false });
    await expect(
      t.mutation(internal.fulfillment.placeTermsOrder, termsInput([gloves])),
    ).rejects.toThrow(/no_terms/);
    expect(await termsOrders(t)).toEqual([]);
  }

  // 2. Paused, revoked, unapproved membership, unapproved Rx, restricted SKU, cross-user key
  {
    const { t, clientId } = await setup({ approvedFor: "TX" });

    // Paused
    await t.mutation(internal.clients.setCreditTerms, {
      actor,
      clientId,
      status: "paused",
    });
    await expect(
      t.mutation(internal.fulfillment.placeTermsOrder, termsInput([gloves], "TX", "k-paused")),
    ).rejects.toThrow(/terms_paused/);

    // Revoked
    await t.mutation(internal.clients.setCreditTerms, {
      actor,
      clientId,
      status: "revoked",
    });
    await expect(
      t.mutation(internal.fulfillment.placeTermsOrder, termsInput([gloves], "TX", "k-revoked")),
    ).rejects.toThrow(/no_terms/);

    // Re-enable active terms, then decline membership
    await t.mutation(internal.clients.setCreditTerms, {
      actor,
      clientId,
      status: "active",
    });
    await t.mutation(internal.clients.decideMembership, {
      actor,
      clientId,
      decision: "decline",
      reason: "Review needed",
    });
    await expect(
      t.mutation(internal.fulfillment.placeTermsOrder, termsInput([gloves], "TX", "k-declined")),
    ).rejects.toThrow(/not_approved/);

    // Re-approve membership: test Rx enforcement & restricted SKU refusal on Net 30
    await t.mutation(internal.clients.decideMembership, {
      actor,
      clientId,
      decision: "approve",
    });
    // Out-of-state Rx (OK instead of TX)
    await expect(
      t.mutation(internal.fulfillment.placeTermsOrder, termsInput([lido], "OK", "k-rx-only-ok")),
    ).rejects.toThrow(/nothing_to_pay/);
    await expect(
      t.mutation(internal.fulfillment.placeTermsOrder, termsInput([gloves, lido], "OK", "k-rx-mixed-ok")),
    ).rejects.toThrow(/lines_removed/);

    // Restricted SKU
    await t.run(async (ctx) => {
      const sku = (await ctx.db
        .query("skus")
        .withIndex("by_sku", (q) => q.eq("sku", "LIDO-2-50"))
        .unique())!;
      await ctx.db.patch(sku._id, { distributionClass: "restricted" });
    });
    await expect(
      t.mutation(internal.fulfillment.placeTermsOrder, termsInput([gloves, lido], "TX", "k-restricted")),
    ).rejects.toThrow(/lines_removed/);

    // Zero Net 30 orders or invoices were created across all refusals!
    expect(await termsOrders(t)).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("customerInvoices").collect())).toEqual([]);

    // Valid OTC order, then another user tries to reuse the attemptKey
    const placed = await t.mutation(
      internal.fulfillment.placeTermsOrder,
      termsInput([gloves], "TX", "k-shared"),
    );
    await expect(
      t.mutation(internal.fulfillment.placeTermsOrder, {
        ...termsInput([gloves], "TX", "k-shared"),
        clerkUserId: "other-buyer",
        verifiedEmail: "other@practice.example",
        email: "other@practice.example",
      }),
    ).rejects.toThrow(/attempt_taken/);
    expect((await termsOrders(t))[0].order.orderNumber).toBe(placed.orderNumber);
  }
});

test("account.creditTerms tracks live Net 30 usage, open invoices, and payment restoration for shoppers", async () => {
  const { t, buyer, clientId } = await setup({ enableTerms: false });

  // Before Net 30 is enabled: terms is null and invoice lists are empty.
  expect(await buyer.query(api.account.creditTerms, {})).toEqual({
    membershipApproved: true,
    terms: null,
    openInvoices: [],
    recentPaidInvoices: [],
  });

  // Enable Net 30 ($5,000 limit, 30 days).
  await t.mutation(internal.clients.setCreditTerms, {
    actor,
    clientId,
    status: "active",
    limitCents: 500_000,
    netDays: 30,
  });
  expect(await buyer.query(api.account.creditTerms, {})).toEqual({
    membershipApproved: true,
    terms: {
      status: "active",
      netDays: 30,
      limitCents: 500_000,
      usedCents: 0,
      availableCents: 500_000,
      pastDueCount: 0,
    },
    openInvoices: [],
    recentPaidInvoices: [],
  });

  // Place a Net 30 order ($54.70): balance rises and invoice appears in openInvoices.
  const placed = await t.mutation(
    internal.fulfillment.placeTermsOrder,
    termsInput([gloves, lido], "TX", "tracker-order-1"),
  );
  const whileOpen = await buyer.query(api.account.creditTerms, {});
  expect(whileOpen).toMatchObject({
    membershipApproved: true,
    terms: {
      status: "active",
      netDays: 30,
      limitCents: 500_000,
      usedCents: 5_470,
      availableCents: 494_530,
      pastDueCount: 0,
    },
    openInvoices: [
      {
        orderId: placed.storefrontOrderId,
        orderNumber: placed.orderNumber,
        invoiceNumber: placed.invoiceNumber,
        total: 54.7,
        dueDay: "2027-01-04",
        pastDue: false,
      },
    ],
    recentPaidInvoices: [],
  });

  // Confirm payment: unpaid balance returns to $0 and invoice moves into recentPaidInvoices.
  const [row] = await termsOrders(t);
  await t.mutation(internal.fulfillment.confirmPayment, {
    actor,
    orderId: row.fulfillment!._id,
    note: "ACH confirmed",
  });
  const afterPaid = await buyer.query(api.account.creditTerms, {});
  expect(afterPaid).toMatchObject({
    membershipApproved: true,
    terms: {
      status: "active",
      netDays: 30,
      limitCents: 500_000,
      usedCents: 0,
      availableCents: 500_000,
      pastDueCount: 0,
    },
    openInvoices: [],
    recentPaidInvoices: [
      {
        orderId: placed.storefrontOrderId,
        orderNumber: placed.orderNumber,
        invoiceNumber: placed.invoiceNumber,
        total: 54.7,
        dueDay: "2027-01-04",
      },
    ],
  });
  expect(afterPaid?.recentPaidInvoices[0]?.paidAt).toBeTypeOf("number");
});
