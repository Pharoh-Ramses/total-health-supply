export type ShipstationHandoffInput = {
  jobKind: string | null | undefined;
  legacySent: boolean;
  paid: boolean;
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
  if (!input.paid && input.hasUnmetStock) {
    return "waiting for payment and stock";
  }
  if (!input.paid) return "waiting for payment";
  if (input.hasUnmetStock) return "waiting for stock";
  return "ready to send";
}
