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

import { placeInvoiceOrderAction } from "../app/actions/checkout";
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

function input(amountCents = 5000) {
  return {
    attemptKey: "attempt-1",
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
  });
  deps.command.mockResolvedValue({
    storefrontOrderId: "order-1",
    orderNumber: "BT-1",
    invoiceNumber: "INV-1",
    total: 50,
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

test("an invoice cart places one order for the server-priced lines and clears them", async () => {
  await expect(placeInvoiceOrderAction(input())).resolves.toEqual({
    ok: true,
    orderId: "order-1",
    orderNumber: "BT-1",
    invoiceNumber: "INV-1",
  });
  const [command, args] = deps.command.mock.calls[0];
  expect(command).toBe("checkout.placeInvoice");
  expect(args).toMatchObject({
    clerkUserId: "buyer-1",
    email: "buyer@example.com",
    attemptKey: "attempt-1",
    shipping: { state: "TX", email: "buyer@example.com" },
  });
  expect(
    args.lineItems.map((item: { sku: string; quantity: number }) => [
      item.sku,
      item.quantity,
    ]),
  ).toEqual([
    ["OTC-1", 2],
    ["RX-1", 1],
  ]);
  expect(deps.remove).toHaveBeenCalledWith(["sku-otc:one_time", "sku-rx:one_time"]);
});

test.each([
  ["pays by card", { kind: "pay", method: "card", removed: [] }],
  [
    "drops a line",
    { kind: "pay", method: "invoice", removed: [{ skuId: "sku-rx", reason: "other_state" }] },
  ],
  ["has nothing to pay", { kind: "nothing_to_pay", removed: [] }],
])("a cart whose plan %s is never placed as an invoice", async (_, plan) => {
  deps.plan.mockResolvedValue({ plan, approvedStates: [] });
  const result = await placeInvoiceOrderAction(input());
  expect(result).toMatchObject({ ok: false, outcome: "not_placed" });
  expect(deps.command).not.toHaveBeenCalled();
});

test("a total the buyer did not see is refused with the current total", async () => {
  const result = await placeInvoiceOrderAction(input(4000));
  expect(result).toMatchObject({ ok: false, outcome: "not_placed" });
  expect(!result.ok && result.error).toContain("$50.00");
  expect(deps.command).not.toHaveBeenCalled();
});

test("a refusal places nothing, and a lost response asks for a retry with the same key", async () => {
  deps.command.mockRejectedValueOnce(
    new StorefrontCommandError("lines_removed", "Some products can't ship to TX."),
  );
  await expect(placeInvoiceOrderAction(input())).resolves.toEqual({
    ok: false,
    outcome: "not_placed",
    error: "Some products can't ship to TX.",
  });

  deps.command.mockRejectedValueOnce(new StorefrontCommandError("unauthorized", "Storefront command failed."));
  const unauthorized = await placeInvoiceOrderAction(input());
  expect(unauthorized).toMatchObject({ ok: false, outcome: "not_placed" });
  expect(!unauthorized.ok && unauthorized.error).toContain("We could not place your order");

  deps.command.mockRejectedValueOnce(new TypeError("fetch failed"));
  const lost = await placeInvoiceOrderAction(input());
  expect(lost).toMatchObject({ ok: false, outcome: "unknown" });
  expect(deps.remove).not.toHaveBeenCalled();
});

test("a cart read failure stops before placing an order", async () => {
  deps.cart.mockRejectedValueOnce(new Error("cart unavailable"));
  await expect(placeInvoiceOrderAction(input())).resolves.toMatchObject({ ok: false, outcome: "not_placed" });
  expect(deps.command).not.toHaveBeenCalled();
});
