export type StatusTone = "positive" | "neutral" | "caution" | "info";

type StatusEntry = { label: string; tone: StatusTone; sale: boolean };

/**
 * Every storefront order status the warehouse knows, in display order. Woo
 * imports and Square checkout share this vocabulary. `sale` decides whether an
 * order's lines count toward sales numbers.
 */
export const ORDER_STATUS = {
  completed: { label: "Completed", tone: "positive", sale: true },
  processing: { label: "Processing", tone: "info", sale: true },
  "on-hold": { label: "On hold", tone: "caution", sale: true },
  pending: { label: "Pending payment", tone: "neutral", sale: false },
  failed: { label: "Failed", tone: "caution", sale: false },
  cancelled: { label: "Cancelled", tone: "neutral", sale: false },
  refunded: { label: "Refunded", tone: "neutral", sale: false },
  "checkout-draft": { label: "Draft", tone: "neutral", sale: false },
  trash: { label: "Deleted", tone: "neutral", sale: false },
} as const satisfies Record<string, StatusEntry>;

export type KnownOrderStatus = keyof typeof ORDER_STATUS;

export type OrderStatusView = { value: string; known: boolean } & StatusEntry;

export const KNOWN_ORDER_STATUSES = Object.keys(ORDER_STATUS) as KnownOrderStatus[];

function isKnown(status: string): status is KnownOrderStatus {
  return Object.prototype.hasOwnProperty.call(ORDER_STATUS, status);
}

/** An unknown status shows its raw name and never counts as a sale. */
export function describeOrderStatus(status: string): OrderStatusView {
  if (isKnown(status)) return { value: status, known: true, ...ORDER_STATUS[status] };
  return { value: status, known: false, label: status, tone: "neutral", sale: false };
}

export function countsAsSale(status: string): boolean {
  return isKnown(status) && ORDER_STATUS[status].sale;
}
