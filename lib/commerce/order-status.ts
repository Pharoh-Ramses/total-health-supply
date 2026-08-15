export const ORDER_STATUS_OPTIONS = [
  { label: "Pending payment", value: "pending" },
  { label: "Processing", value: "processing" },
  { label: "Packed", value: "packed" },
  { label: "Shipped", value: "shipped" },
  { label: "Completed", value: "completed" },
  { label: "On hold", value: "on-hold" },
  { label: "Cancelled", value: "cancelled" },
  { label: "Refunded", value: "refunded" },
  { label: "Failed", value: "failed" },
  { label: "Trash", value: "trash" },
] as const;

export type OrderStatus = (typeof ORDER_STATUS_OPTIONS)[number]["value"];

export const OPEN_FULFILLMENT_STATUSES = new Set<string>([
  "pending",
  "processing",
  "packed",
  "on-hold",
]);

export function isOrderStatus(value: string): value is OrderStatus {
  return ORDER_STATUS_OPTIONS.some((option) => option.value === value);
}
