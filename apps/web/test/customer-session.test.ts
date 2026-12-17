import { beforeEach, expect, test, vi } from "vitest";
import { getCustomerSession } from "../lib/commerce/customer-session";
import { ensureStorefrontCustomer, getStorefrontCustomer } from "../lib/commerce/queries";

vi.mock("@/lib/auth", () => ({
  getAuthUserId: async () => "buyer",
  getAuthUser: async () => ({ primaryEmailAddress: { emailAddress: "Buyer@Example.com" } }),
}));

vi.mock("@/lib/commerce/queries", async (load) => ({
  ...await load<typeof import("../lib/commerce/queries")>(),
  ensureStorefrontCustomer: vi.fn(),
  getStorefrontCustomer: vi.fn(),
}));

type Customer = NonNullable<Awaited<ReturnType<typeof getStorefrontCustomer>>>;
const current: Customer = {
  _id: "placeholder" as Customer["_id"],
  storefrontId: "ths" as Customer["storefrontId"],
  clerkUserId: "buyer",
  email: "buyer@example.com",
  ordersCount: 0,
  totalSpent: 0,
};

beforeEach(() => vi.resetAllMocks());

test("the first session after verification uses the recovered order history immediately", async () => {
  vi.mocked(getStorefrontCustomer).mockResolvedValue({ ...current, canClaimHistory: true });
  vi.mocked(ensureStorefrontCustomer).mockResolvedValue({
    ...current, _id: "imported" as Customer["_id"], ordersCount: 1, totalSpent: 13,
  });
  expect(await getCustomerSession()).toMatchObject({
    matched: true,
    customer: { id: "imported", ordersCount: 1, totalSpent: 13 },
  });
});

test("an empty profile without a verified match is left alone", async () => {
  vi.mocked(getStorefrontCustomer).mockResolvedValue(current);
  expect(await getCustomerSession()).toMatchObject({
    matched: true,
    customer: { id: "placeholder", ordersCount: 0 },
  });
  expect(ensureStorefrontCustomer).not.toHaveBeenCalled();
});
