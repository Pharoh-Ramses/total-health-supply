import { beforeEach, expect, test, vi } from "vitest";

const deps = vi.hoisted(() => ({
  charge: vi.fn(),
  record: vi.fn(),
  clear: vi.fn(),
  products: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  getAuthUserId: async () => "buyer-1",
  getAuthUser: async () => null,
}));
vi.mock("@/lib/cart/store", () => ({
  getCart: async () => ({
    updatedAt: "2026-11-07",
    items: [
      {
        key: "sku-1:one_time",
        productId: "sku-1",
        slug: "syringe",
        title: "Syringe",
        sku: "S1",
        variationWooCommerceId: null,
        quantity: 2,
        purchaseType: "one_time",
        subscriptionFrequency: null,
      },
    ],
  }),
  clearCart: deps.clear,
}));
vi.mock("@/lib/catalog/queries", () => ({ getProductsByIds: deps.products }));
vi.mock("@/lib/square/client", () => ({
  getSquareClient: () => ({ payments: { create: deps.charge } }),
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

function request() {
  return new Request("http://localhost/api/checkout/square/payment", {
    method: "POST",
    body: JSON.stringify({
      sourceId: "token-1",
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
  deps.products.mockResolvedValue([
    { _id: "sku-1", sku: "S1", price: 10, variations: [] },
  ]);
  deps.charge.mockResolvedValue({
    payment: { id: "payment-1", status: "COMPLETED" },
  });
  deps.record.mockResolvedValue({ orderId: "order-1", orderNumber: "1001" });
  deps.clear.mockResolvedValue(undefined);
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
