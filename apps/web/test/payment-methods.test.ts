import { SquareError } from "square";
import { beforeEach, expect, test, vi } from "vitest";

const deps = vi.hoisted(() => ({
  user: vi.fn(),
  search: vi.fn(),
  createCustomer: vi.fn(),
  get: vi.fn(),
  create: vi.fn(),
  disable: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ getAuthUser: deps.user }));
vi.mock("next/cache", () => ({ refresh: deps.refresh }));
vi.mock("@/lib/square/client", () => ({
  getSquareClient: () => ({
    customers: { search: deps.search, create: deps.createCustomer },
    cards: { get: deps.get, create: deps.create, disable: deps.disable },
  }),
}));
import {
  removeCardAction,
  saveCardAction,
} from "../app/actions/payment-methods";

const card = {
  id: "ccof:mine",
  customerId: "customer-1",
  enabled: true,
  last4: "1111",
  cardBrand: "VISA",
  expMonth: BigInt(12),
  expYear: BigInt(2031),
};
const input = {
  sourceId: "cnon:private-token",
  idempotencyKey: "attempt-1",
  cardholderName: "Ada Buyer",
  customerId: "forged-customer",
};

beforeEach(() => {
  vi.resetAllMocks();
  deps.user.mockResolvedValue({
    id: "user_1",
    primaryEmailAddress: { emailAddress: "ada@example.com" },
  });
  deps.search.mockResolvedValue({ customers: [{ id: "customer-1" }] });
  deps.get.mockResolvedValue({ card });
  deps.create.mockResolvedValue({ card });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

test("signed-out calls cannot save or disable cards", async () => {
  deps.user.mockResolvedValue(null);
  expect((await saveCardAction(input)).ok).toBe(false);
  expect((await removeCardAction(card.id)).ok).toBe(false);
  expect(deps.search).not.toHaveBeenCalled();
  expect(deps.create).not.toHaveBeenCalled();
  expect(deps.disable).not.toHaveBeenCalled();
});

test("save resolves the customer from server Clerk identity and ignores a forged customer id", async () => {
  expect((await saveCardAction(input)).ok).toBe(true);
  expect(deps.search).toHaveBeenCalledWith(
    expect.objectContaining({
      query: expect.objectContaining({
        filter: { referenceId: { exact: "user_1" } },
      }),
    }),
  );
  expect(deps.create).toHaveBeenCalledWith(
    expect.objectContaining({
      card: { customerId: "customer-1", cardholderName: "Ada Buyer" },
    }),
  );
});

test("an ambiguous save can retry the identical token and key without logging the token", async () => {
  deps.create.mockRejectedValueOnce(new Error(input.sourceId));
  expect(await saveCardAction(input)).toMatchObject({
    ok: false,
    retryable: true,
  });
  expect((await saveCardAction(input)).ok).toBe(true);
  expect(deps.create.mock.calls[0][0]).toEqual(deps.create.mock.calls[1][0]);
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(
    input.sourceId,
  );
});

test("different shoppers cannot collide by submitting the same save idempotency key", async () => {
  await saveCardAction(input);
  deps.user.mockResolvedValue({
    id: "user_2",
    primaryEmailAddress: { emailAddress: "other@example.com" },
  });
  await saveCardAction(input);
  expect(deps.create.mock.calls[0][0].idempotencyKey).not.toBe(
    deps.create.mock.calls[1][0].idempotencyKey,
  );
});

test("a declined card asks for new details rather than replaying a rejected token", async () => {
  deps.create.mockRejectedValue(
    new SquareError({
      statusCode: 400,
      body: {
        errors: [{ code: "CARD_DECLINED", category: "PAYMENT_METHOD_ERROR" }],
      },
    }),
  );
  expect(await saveCardAction(input)).toMatchObject({
    ok: false,
    retryable: false,
  });
});

test("stored card ids and invalid input cannot be saved as tokens", async () => {
  expect((await saveCardAction({ ...input, sourceId: card.id })).ok).toBe(
    false,
  );
  expect((await saveCardAction({ ...input, idempotencyKey: " " })).ok).toBe(
    false,
  );
  expect(deps.create).not.toHaveBeenCalled();
});

test("remove checks ownership before disabling, and a repeated removal is harmless", async () => {
  expect((await removeCardAction(card.id)).ok).toBe(true);
  expect(deps.disable).toHaveBeenCalledExactlyOnceWith({ cardId: card.id });
  deps.get.mockResolvedValue({ card: { ...card, enabled: false } });
  expect((await removeCardAction(card.id)).ok).toBe(true);
  expect(deps.disable).toHaveBeenCalledTimes(1);
});

test.each(["customer-stranger", undefined])(
  "another customer's card cannot be disabled (%s)",
  async (customerId) => {
    deps.get.mockResolvedValue({ card: { ...card, customerId } });
    await removeCardAction(card.id);
    expect(deps.disable).not.toHaveBeenCalled();
  },
);

test("a card lookup outage cannot disable a card or expose processor details", async () => {
  deps.get.mockRejectedValue(new Error("private processor detail"));
  const result = await removeCardAction(card.id);
  expect(result.ok).toBe(false);
  expect(JSON.stringify(result)).not.toContain("private processor detail");
  expect(deps.disable).not.toHaveBeenCalled();
});
