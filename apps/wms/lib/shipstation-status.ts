export type ShipstationHandoffInput = {
  jobKind: string | null | undefined;
  legacySent: boolean;
  paid: boolean;
  releasedForFulfillment?: boolean;
  orderStatus: "received" | "reserved" | "packed" | "shipped" | "cancelled";
  queue: string;
  exceptionKind: string | null | undefined;
  hasUnmetStock: boolean;
};

export function shipstationHandoffStatus(
  input: ShipstationHandoffInput,
): string {
  if (input.jobKind) return input.jobKind;
  if (input.legacySent) return "created before this workflow";
  if (input.orderStatus === "cancelled") return "cancelled";
  if (input.orderStatus === "shipped") return "already dispatched";
  if (input.exceptionKind === "missing_measurements") {
    return "waiting for product weights";
  }
  if (input.queue === "exception") return "paused for an exception";
  const released = input.releasedForFulfillment ?? input.paid;
  if (!released && input.hasUnmetStock) {
    return "waiting for payment and stock";
  }
  if (!released) return "waiting for payment";
  if (input.hasUnmetStock) return "waiting for stock";
  return "ready to send";
}
