import { SquareError, type Card } from "square";

import { getSquareClient } from "./client";

export type SquareCustomerId = string & { readonly __brand: "SquareCustomerId" };
/** A card id Square has confirmed belongs to the shopper's customer. Only these are charged or disabled. */
export type OwnedCardId = string & { readonly __brand: "OwnedCardId" };

export type CardBrand =
  | "visa"
  | "mastercard"
  | "amex"
  | "discover"
  | "diners"
  | "jcb"
  | "unionpay"
  | "other";

export type SavedCard = {
  id: OwnedCardId;
  brand: CardBrand;
  last4: string;
  expMonth: number;
  expYear: number;
  cardholderName: string | null;
};

const BRANDS: Partial<Record<NonNullable<Card["cardBrand"]>, CardBrand>> = {
  VISA: "visa",
  MASTERCARD: "mastercard",
  AMERICAN_EXPRESS: "amex",
  DISCOVER: "discover",
  DISCOVER_DINERS: "diners",
  JCB: "jcb",
  CHINA_UNIONPAY: "unionpay",
};

function parseCard(card: Card | undefined): SavedCard | null {
  if (!card?.id || !card.last4 || card.expMonth == null || card.expYear == null) {
    return null;
  }
  return {
    id: card.id as OwnedCardId,
    brand: (card.cardBrand && BRANDS[card.cardBrand]) || "other",
    last4: card.last4,
    expMonth: Number(card.expMonth),
    expYear: Number(card.expYear),
    cardholderName: card.cardholderName?.trim() || null,
  };
}

/** The shopper's Square customer, or null when they have never saved a card. */
export async function findSquareCustomer(clerkUserId: string): Promise<SquareCustomerId | null> {
  const { customers } = await getSquareClient().customers.search({
    query: {
      filter: { referenceId: { exact: clerkUserId } },
      sort: { field: "CREATED_AT", order: "ASC" },
    },
    limit: BigInt(1),
  });
  const id = customers?.[0]?.id;
  return id ? (id as SquareCustomerId) : null;
}

export async function squareCustomerFor(shopper: {
  clerkUserId: string;
  email: string;
  givenName?: string;
  familyName?: string;
}): Promise<SquareCustomerId> {
  const found = await findSquareCustomer(shopper.clerkUserId);
  if (found) return found;
  // Search lags creation, so a retry falls through to create; the fixed key makes Square replay the first customer.
  const { customer } = await getSquareClient().customers.create({
    idempotencyKey: `ths-customer-${shopper.clerkUserId}`,
    referenceId: shopper.clerkUserId,
    // Square requires a name or contact field. A fixed label keeps retries stable after profile edits.
    givenName: "THS shopper",
  });
  if (!customer?.id) throw new Error("Square did not return a customer id.");
  return customer.id as SquareCustomerId;
}

export async function listCards(customerId: SquareCustomerId): Promise<SavedCard[]> {
  const page = await getSquareClient().cards.list({ customerId });
  const cards: SavedCard[] = [];
  for await (const card of page) {
    const saved = card.enabled === false || card.customerId !== customerId ? null : parseCard(card);
    if (saved) cards.push(saved);
  }
  return cards;
}

export async function saveCard(input: {
  customerId: SquareCustomerId;
  sourceId: string;
  idempotencyKey: string;
  cardholderName?: string;
}): Promise<SavedCard> {
  const { card } = await getSquareClient().cards.create({
    idempotencyKey: input.idempotencyKey,
    sourceId: input.sourceId,
    card: { customerId: input.customerId, cardholderName: input.cardholderName },
  });
  const saved = parseCard(card);
  if (!saved) throw new Error("Square did not return the saved card.");
  return saved;
}

export async function ownedCard(customerId: SquareCustomerId, cardId: string): Promise<SavedCard | null> {
  let card: Card | undefined;
  try {
    ({ card } = await getSquareClient().cards.get({ cardId }));
  } catch (error) {
    if (error instanceof SquareError && error.statusCode === 404) return null;
    throw error;
  }
  if (!card || card.customerId !== customerId || card.enabled === false) return null;
  return parseCard(card);
}

export async function removeCard(cardId: OwnedCardId): Promise<void> {
  await getSquareClient().cards.disable({ cardId });
}
