import { beforeEach, expect, test, vi } from "vitest";

const deps = vi.hoisted(() => ({
  cart: vi.fn(),
  products: vi.fn(),
  plan: vi.fn(),
  command: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  getAuthUserId: async () => "buyer-1",
  getAuthUser: async () => null,
}));
vi.mock("@/lib/cart/store", () => ({
  getCart: async () => deps.cart(),
  removeCartItems: deps.remove,
}));
vi.mock("@/lib/catalog/queries", () => ({ getProductsByIds: deps.products }));
vi.mock("@/lib/convex/client", async () => {
  const { getFunctionName } = await import("convex/server");
  return {
    getShopperConvexClient: async () => ({
      query: async (ref: Parameters<typeof getFunctionName>[0]) =>
        getFunctionName(ref) === "commerce:checkoutPlan" ? deps.plan() : null,
    }),
  };
});
vi.mock("@/lib/convex/command", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/convex/command")>()),
  storefrontCommand: deps.command,
}));

import { placeTermsOrderAction } from "../app/actions/checkout";
import { StorefrontCommandError } from "../lib/convex/command";

const shipping = {
  firstName: "Ada",
  lastName: "Buyer",
  company: "Bright Clinic",
  address1: "1 Main St",
  address2: "",
  city: "Austin",
  state: "TX",
  postcode: "78701",
  country: "US",
  phone: "5125550100",
};

const eligibleTerms = {
  status: "eligible" as const,
  netDays: 30,
  limitCents: 500_000,
  usedCents: 0,
  availableCents: 500_000,
  pastDueCount: 0,
};

function input(amountCents = 5000) {
  return {
    attemptKey: "terms-attempt-1",
    email: "Buyer@Example.com",
    shipping,
    billing: shipping,
    amountCents,
    subscribeTermsAccepted: false,
  };
}

function line(productId: string, quantity: number) {
  return {
    key: `${productId}:one_time`,
    productId,
    slug: productId,
    title: productId,
    sku: productId.toUpperCase(),
    variationWooCommerceId: null,
    quantity,
    purchaseType: "one_time",
    subscriptionFrequency: null,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  deps.cart.mockReturnValue({
    updatedAt: "2026-12-07",
    items: [line("sku-otc", 2), line("sku-rx", 1)],
  });
  deps.products.mockResolvedValue([
    { _id: "sku-otc", sku: "OTC-1", price: 10, variations: [] },
    {
      _id: "sku-rx",
      sku: "RX-1",
      price: 30,
      variations: [],
      distributionClass: "provider_only",
    },
  ]);
  deps.plan.mockResolvedValue({
    plan: { kind: "pay", method: "invoice", removed: [] },
    approvedStates: ["TX"],
    terms: eligibleTerms,
  });
  deps.command.mockResolvedValue({
    storefrontOrderId: "order-terms-1",
    orderNumber: "NT-1",
    invoiceNumber: "INV-9",
    total: 50,
    dueDay: "2027-01-04",
    netDays: 30,
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

test("an eligible Net 30 cart places one terms order and clears payable lines", async () => {
  await expect(placeTermsOrderAction(input())).resolves.toEqual({
    ok: true,
    orderId: "order-terms-1",
    orderNumber: "NT-1",
    invoiceNumber: "INV-9",
    dueDay: "2027-01-04",
    netDays: 30,
  });
  const [command, args] = deps.command.mock.calls[0];
  expect(command).toBe("checkout.placeTerms");
  expect(args.lineItems.map((item: { sku: string }) => item.sku)).toEqual([
    "OTC-1",
    "RX-1",
  ]);
  expect(deps.remove).toHaveBeenCalledWith([
    "sku-otc:one_time",
    "sku-rx:one_time",
  ]);
});

test("when an unapproved Rx line is removed, Net 30 orders only the payable OTC lines and keeps the Rx line in cart", async () => {
  deps.plan.mockResolvedValue({
    plan: {
      kind: "pay",
      method: "card",
      removed: [{ skuId: "sku-rx", reason: "other_state" }],
    },
    approvedStates: ["TX"],
    terms: eligibleTerms,
  });
  const result = await placeTermsOrderAction(input(2000));
  expect(result).toMatchObject({ ok: true, orderNumber: "NT-1" });
  const [, args] = deps.command.mock.calls[0];
  expect(args.lineItems.map((item: { sku: string }) => item.sku)).toEqual([
    "OTC-1",
  ]);
  expect(deps.remove).toHaveBeenCalledWith(["sku-otc:one_time"]);
});

test.each([
  ["has no terms", null, 5000],
  ["is paused", { ...eligibleTerms, status: "paused" as const }, 5000],
  [
    "has a past-due invoice",
    { ...eligibleTerms, status: "past_due" as const, pastDueCount: 1 },
    5000,
  ],
  [
    "exceeds remaining credit",
    { ...eligibleTerms, usedCents: 496_000, availableCents: 4_000 },
    5000,
  ],
  ["has unapproved membership", { ...eligibleTerms, status: "not_approved" as const }, 5000],
])("refuses before calling Convex when client %s", async (_, terms, amountCents) => {
  deps.plan.mockResolvedValue({
    plan: { kind: "pay", method: "card", removed: [] },
    approvedStates: [],
    terms,
  });
  const result = await placeTermsOrderAction(input(amountCents));
  expect(result).toMatchObject({ ok: false, outcome: "not_placed" });
  expect(deps.command).not.toHaveBeenCalled();
});

test("refuses nothing_to_pay and total mismatch without calling Convex", async () => {
  deps.plan.mockResolvedValueOnce({
    plan: {
      kind: "nothing_to_pay",
      removed: [{ skuId: "sku-rx", reason: "no_license" }],
    },
    approvedStates: [],
    terms: eligibleTerms,
  });
  expect(await placeTermsOrderAction(input())).toMatchObject({
    ok: false,
    outcome: "not_placed",
  });

  expect(await placeTermsOrderAction(input(4000))).toMatchObject({
    ok: false,
    outcome: "not_placed",
  });
  expect(deps.command).not.toHaveBeenCalled();
});

test("propagates Convex command refusals and marks lost responses unknown", async () => {
  deps.command.mockRejectedValueOnce(
    new StorefrontCommandError("over_limit", "Order exceeds credit limit."),
  );
  expect(await placeTermsOrderAction(input())).toEqual({
    ok: false,
    outcome: "not_placed",
    error: "Order exceeds credit limit.",
  });

  deps.command.mockRejectedValueOnce(new TypeError("network lost"));
  expect(await placeTermsOrderAction(input())).toMatchObject({
    ok: false,
    outcome: "unknown",
  });
  expect(deps.remove).not.toHaveBeenCalled();
});

test("a cart read failure stops before placing an order", async () => {
  deps.cart.mockRejectedValueOnce(new Error("cart unavailable"));
  await expect(placeTermsOrderAction(input())).resolves.toMatchObject({ ok: false, outcome: "not_placed" });
  expect(deps.command).not.toHaveBeenCalled();
});
