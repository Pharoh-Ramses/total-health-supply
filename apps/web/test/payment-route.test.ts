import { beforeEach, expect, test, vi } from "vitest";

const deps = vi.hoisted(() => ({
  charge: vi.fn(),
  record: vi.fn(),
  clear: vi.fn(),
  products: vi.fn(),
  searchCustomers: vi.fn(),
  getCard: vi.fn(),
  user: vi.fn(),
  cart: vi.fn(),
  plan: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  getAuthUserId: async () => "buyer-1",
  getAuthUser: deps.user,
}));
function cartLine(productId: string, quantity: number) {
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
vi.mock("@/lib/cart/store", () => ({
  getCart: async () => deps.cart(),
  removeCartItems: deps.clear,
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
vi.mock("@/lib/square/client", () => ({
  getSquareClient: () => ({
    payments: { create: deps.charge },
    customers: { search: deps.searchCustomers },
    cards: { get: deps.getCard },
  }),
}));
vi.mock("@/lib/square/config", () => ({
  getSquareServerConfig: () => ({
    locationId: "location-1",
    environment: "sandbox",
  }),
}));
vi.mock("@/lib/commerce/record-square-order", () => ({
  recordSquareOrder: deps.record,
}));
import { POST } from "../app/api/checkout/square/payment/route";

function request(
  source: { sourceId?: string; cardId?: string } = { sourceId: "cnon:token-1" },
  amountCents = 2000,
) {
  return new Request("http://localhost/api/checkout/square/payment", {
    method: "POST",
    body: JSON.stringify({
      ...source,
      amountCents,
      idempotencyKey: "attempt-1",
      email: "buyer@example.com",
      shipping: {
        firstName: "Ada",
        lastName: "Buyer",
        address1: "1 Main St",
        address2: "",
        city: "Irvine",
        state: "CA",
        postcode: "92612",
        country: "US",
        phone: "6574953625",
      },
    }),
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  deps.user.mockResolvedValue(null);
  deps.cart.mockReturnValue({
    updatedAt: "2026-11-07",
    items: [cartLine("sku-1", 2)],
  });
  deps.plan.mockResolvedValue({
    plan: { kind: "pay", method: "card", removed: [] },
    approvedStates: [],
  });
  deps.products.mockResolvedValue([
    { _id: "sku-1", sku: "S1", price: 10, variations: [] },
  ]);
  deps.charge.mockResolvedValue({
    payment: { id: "payment-1", status: "COMPLETED" },
  });
  deps.record.mockResolvedValue({ orderId: "order-1", orderNumber: "1001" });
  deps.clear.mockResolvedValue(undefined);
  deps.searchCustomers.mockResolvedValue({ customers: [{ id: "customer-buyer-1" }] });
  deps.getCard.mockResolvedValue({
    card: {
      id: "ccof:card-1",
      customerId: "customer-buyer-1",
      enabled: true,
      cardBrand: "VISA",
      last4: "1111",
      expMonth: BigInt(12),
      expYear: BigInt(2030),
    },
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
test("a captured payment remains identifiable when recording the order fails", async () => {
  deps.record.mockRejectedValue(new Error("private backend detail"));
  const response = await POST(request());
  const body = await response.json();
  expect(response.status).toBe(500);
  expect(body.paymentId).toBe("payment-1");
  expect(body.error).not.toContain("private backend detail");
  expect(deps.clear).not.toHaveBeenCalled();
});

test.each(["verified", "unverified"])(
  "checkout associates a practice only with a %s Clerk email",
  async (status) => {
    deps.user.mockResolvedValue({
      primaryEmailAddress: {
        emailAddress: "member@practice.com",
        verification: { status },
      },
    });
    expect((await POST(request())).status).toBe(200);
    expect(deps.record.mock.calls[0][0]).toMatchObject({
      email: "buyer@example.com",
      verifiedEmail: status === "verified" ? "member@practice.com" : undefined,
    });
  },
);
test("a lost processor response never tells the shopper it is safe to pay again", async () => {
  deps.charge.mockRejectedValue(new Error("connection reset"));
  const response = await POST(request());
  const body = await response.json();
  expect(response.status).toBe(500);
  expect(body.outcome).not.toBe("not_charged");
  expect(body.paymentId).toBeUndefined();
  expect(deps.record).not.toHaveBeenCalled();
});
test("missing cart prices prevent the charge on the server", async () => {
  deps.products.mockResolvedValue([]);
  const response = await POST(request());
  expect(response.status).toBe(400);
  expect((await response.json()).outcome).toBe("not_charged");
  expect(deps.charge).not.toHaveBeenCalled();
});
test("cart cleanup failure still returns the saved order and payment", async () => {
  deps.clear.mockRejectedValue(new Error("cookie unavailable"));
  const response = await POST(request());
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    ok: true,
    paymentId: "payment-1",
    orderId: "order-1",
  });
});
test("repeated requests use the same provider idempotency key and server-priced amount", async () => {
  await POST(request());
  await POST(request());
  expect(deps.charge.mock.calls[0][0].idempotencyKey).toBe(
    deps.charge.mock.calls[1][0].idempotencyKey,
  );
  expect(deps.charge.mock.calls[0][0].amountMoney.amount).toBe(BigInt(2000));
});

test("a pending payment never appears as a completed order", async () => {
  deps.charge.mockResolvedValue({
    payment: { id: "payment-1", status: "PENDING" },
  });
  const response = await POST(request());
  expect(response.status).toBe(202);
  const body = await response.json();
  expect(body.ok).not.toBe(true);
  expect(body.outcome).toBe("unknown");
  expect(deps.record).not.toHaveBeenCalled();
});

test("a new card token is charged as the source without a customer", async () => {
  const response = await POST(request({ sourceId: "cnon:token-1" }));
  expect(response.status).toBe(200);
  expect(deps.charge.mock.calls[0][0].sourceId).toBe("cnon:token-1");
  expect(deps.charge.mock.calls[0][0].customerId).toBeUndefined();
});

test("a saved card is charged with the shopper's Square customer", async () => {
  const response = await POST(request({ cardId: "ccof:card-1" }));
  expect(response.status).toBe(200);
  expect(deps.charge.mock.calls[0][0]).toMatchObject({
    sourceId: "ccof:card-1",
    customerId: "customer-buyer-1",
  });
});

test.each([
  ["both a token and a saved card", { sourceId: "cnon:token-1", cardId: "ccof:card-1" }],
  ["neither a token nor a saved card", {}],
  ["a blank saved card id", { cardId: "  " }],
])("a body with %s is refused without charging", async (_, source) => {
  const response = await POST(request(source));
  expect(response.status).toBe(400);
  expect((await response.json()).outcome).toBe("not_charged");
  expect(deps.charge).not.toHaveBeenCalled();
});

test("another customer's saved card is refused without charging", async () => {
  deps.getCard.mockResolvedValue({
    card: { id: "ccof:card-1", customerId: "customer-stranger", enabled: true, last4: "1111", expMonth: BigInt(1), expYear: BigInt(2030) },
  });
  const response = await POST(request({ cardId: "ccof:card-1" }));
  expect((await response.json()).outcome).toBe("not_charged");
  expect(deps.charge).not.toHaveBeenCalled();
});

test("a shopper with no Square customer cannot charge a saved card", async () => {
  deps.searchCustomers.mockResolvedValue({ customers: [] });
  const response = await POST(request({ cardId: "ccof:card-1" }));
  expect((await response.json()).outcome).toBe("not_charged");
  expect(deps.charge).not.toHaveBeenCalled();
});

test("a failed saved card lookup tells the shopper nothing was charged", async () => {
  deps.getCard.mockRejectedValue(new Error("connection reset"));
  const response = await POST(request({ cardId: "ccof:card-1" }));
  expect(response.status).toBe(503);
  expect((await response.json()).outcome).toBe("not_charged");
  expect(deps.charge).not.toHaveBeenCalled();
});

test("a stored card submitted as a token cannot bypass the ownership check", async () => {
  const response = await POST(request({ sourceId: "ccof:someone-elses-card" }));
  expect(response.status).toBe(400);
  expect(deps.charge).not.toHaveBeenCalled();
});

test("retries of a saved-card charge preserve the provider idempotency key", async () => {
  await POST(request({ cardId: "ccof:card-1" }));
  await POST(request({ cardId: "ccof:card-1" }));
  expect(deps.charge.mock.calls[0][0]).toEqual(deps.charge.mock.calls[1][0]);
});


test.each(["CASH", "EXTERNAL"])("%s cannot be submitted as an online card payment", async (sourceId) => {
  const response = await POST(request({ sourceId }));
  expect(response.status).toBe(400);
  expect(deps.charge).not.toHaveBeenCalled();
});

test("a prescription cart that pays by invoice is refused before any charge", async () => {
  deps.plan.mockResolvedValue({
    plan: { kind: "pay", method: "invoice", removed: [] },
    approvedStates: ["CA"],
  });
  const response = await POST(request());
  expect(response.status).toBe(400);
  expect((await response.json()).outcome).toBe("not_charged");
  expect(deps.charge).not.toHaveBeenCalled();
});

test("a cart with nothing the buyer may order is refused before any charge", async () => {
  deps.plan.mockResolvedValue({
    plan: { kind: "nothing_to_pay", removed: [{ skuId: "sku-1", reason: "no_license" }] },
    approvedStates: [],
  });
  const response = await POST(request());
  expect(response.status).toBe(400);
  expect(deps.charge).not.toHaveBeenCalled();
});

test("lines the plan removes are not charged and stay in the cart", async () => {
  deps.cart.mockReturnValue({
    updatedAt: "2026-11-07",
    items: [cartLine("sku-1", 2), cartLine("sku-rx", 1)],
  });
  deps.products.mockResolvedValue([
    { _id: "sku-1", sku: "SKU-1", price: 10, variations: [] },
    { _id: "sku-rx", sku: "SKU-RX", price: 30, variations: [], distributionClass: "provider_only" },
  ]);
  deps.plan.mockResolvedValue({
    plan: { kind: "pay", method: "card", removed: [{ skuId: "sku-rx", reason: "no_license" }] },
    approvedStates: [],
  });
  const response = await POST(request());
  expect(response.status).toBe(200);
  expect(deps.charge.mock.calls[0][0].amountMoney.amount).toBe(BigInt(2000));
  expect(deps.record.mock.calls[0][0].summary.items.map((item: { skuId: string }) => item.skuId)).toEqual(["sku-1"]);
  expect(deps.clear).toHaveBeenCalledWith(["sku-1:one_time"]);
});

test("a total the buyer did not see is refused before any charge", async () => {
  const response = await POST(request({ sourceId: "cnon:token-1" }, 5000));
  expect(response.status).toBe(409);
  expect((await response.json()).outcome).toBe("not_charged");
  expect(deps.charge).not.toHaveBeenCalled();
});

test("a payment plan that cannot load is refused before any charge", async () => {
  deps.plan.mockRejectedValue(new Error("convex down"));
  const response = await POST(request());
  expect(response.status).toBe(503);
  expect((await response.json()).outcome).toBe("not_charged");
  expect(deps.charge).not.toHaveBeenCalled();
});

test("a cart read failure stops before charging the card", async () => {
  deps.cart.mockRejectedValueOnce(new Error("cart unavailable"));
  const response = await POST(request());
  expect(response.status).toBe(503);
  expect((await response.json()).outcome).toBe("not_charged");
  expect(deps.charge).not.toHaveBeenCalled();
});
