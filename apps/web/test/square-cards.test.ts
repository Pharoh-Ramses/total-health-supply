import { SquareError } from "square";
import { beforeEach, expect, test, vi } from "vitest";

const square = vi.hoisted(() => ({
  searchCustomers: vi.fn(),
  createCustomer: vi.fn(),
  getCard: vi.fn(),
  listCards: vi.fn(),
}));
vi.mock("@/lib/square/client", () => ({
  getSquareClient: () => ({
    customers: { search: square.searchCustomers, create: square.createCustomer },
    cards: { get: square.getCard, list: square.listCards },
  }),
}));
import { listCards, ownedCard, squareCustomerFor, type SquareCustomerId } from "../lib/square/cards";

const mine = "customer-mine" as SquareCustomerId;
const visa = {
  id: "ccof:visa",
  customerId: "customer-mine",
  enabled: true,
  cardBrand: "VISA",
  last4: "1111",
  expMonth: BigInt(4),
  expYear: BigInt(2031),
  cardholderName: "Ada Buyer",
};

beforeEach(() => vi.resetAllMocks());

test("ownedCard returns the shopper's own enabled card", async () => {
  square.getCard.mockResolvedValue({ card: visa });
  expect(await ownedCard(mine, "ccof:visa")).toEqual({
    id: "ccof:visa",
    brand: "visa",
    last4: "1111",
    expMonth: 4,
    expYear: 2031,
    cardholderName: "Ada Buyer",
  });
});

test("ownedCard refuses another customer's card", async () => {
  square.getCard.mockResolvedValue({ card: { ...visa, customerId: "customer-stranger" } });
  expect(await ownedCard(mine, "ccof:visa")).toBeNull();
});

test("ownedCard refuses a disabled card and an unknown card", async () => {
  square.getCard.mockResolvedValueOnce({ card: { ...visa, enabled: false } });
  expect(await ownedCard(mine, "ccof:visa")).toBeNull();
  square.getCard.mockRejectedValueOnce(new SquareError({ statusCode: 404 }));
  expect(await ownedCard(mine, "ccof:missing")).toBeNull();
});

test("ownedCard surfaces a Square outage instead of reading it as not owned", async () => {
  square.getCard.mockRejectedValue(new SquareError({ statusCode: 503 }));
  await expect(ownedCard(mine, "ccof:visa")).rejects.toThrow();
});

test("squareCustomerFor reuses the customer found by Clerk user id", async () => {
  square.searchCustomers.mockResolvedValue({ customers: [{ id: "customer-mine" }] });
  expect(await squareCustomerFor({ clerkUserId: "user_1", email: "ada@example.com" })).toBe("customer-mine");
  expect(square.createCustomer).not.toHaveBeenCalled();
});

test("squareCustomerFor creates with a key fixed to the Clerk user, so a retry replays one customer", async () => {
  square.searchCustomers.mockResolvedValue({ customers: [] });
  square.createCustomer.mockResolvedValue({ customer: { id: "customer-new" } });
  await squareCustomerFor({ clerkUserId: "user_1", email: "ada@example.com" });
  await squareCustomerFor({ clerkUserId: "user_1", email: "ada@example.com" });
  const [first, second] = square.createCustomer.mock.calls.map(([request]) => request);
  expect(first).toMatchObject({ idempotencyKey: "ths-customer-user_1", referenceId: "user_1", givenName: "THS shopper" });
  expect(second.idempotencyKey).toBe(first.idempotencyKey);
});

test("listCards keeps only enabled cards and names unknown brands other", async () => {
  square.listCards.mockResolvedValue(
    (async function* () {
      yield visa;
      yield { ...visa, id: "ccof:old", enabled: false };
      yield { ...visa, id: "ccof:stranger", customerId: "customer-stranger" };
      yield { ...visa, id: "ccof:gift", cardBrand: "SQUARE_GIFT_CARD", cardholderName: null };
    })(),
  );
  const cards = await listCards(mine);
  expect(cards.map((card) => [card.id, card.brand])).toEqual([
    ["ccof:visa", "visa"],
    ["ccof:gift", "other"],
  ]);
});


test("customer creation retries keep the payload stable after profile changes", async () => {
  square.searchCustomers.mockResolvedValue({ customers: [] });
  square.createCustomer.mockResolvedValue({ customer: { id: "customer-new" } });
  await squareCustomerFor({ clerkUserId: "user_1", email: "old@example.com", givenName: "Old" });
  await squareCustomerFor({ clerkUserId: "user_1", email: "new@example.com", givenName: "New" });
  expect(square.createCustomer.mock.calls[0][0]).toEqual(square.createCustomer.mock.calls[1][0]);
});
