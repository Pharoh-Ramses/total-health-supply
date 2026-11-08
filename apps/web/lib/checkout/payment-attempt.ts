export type PaymentAttempt =
  | { kind: "ready"; key: string }
  | { kind: "pending"; key: string }
  | { kind: "received"; key: string; paymentId: string };

export function readPaymentAttempt(raw: string | null): PaymentAttempt | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (
      typeof value !== "object" ||
      value === null ||
      !("key" in value) ||
      typeof value.key !== "string" ||
      !("kind" in value)
    )
      return null;
    if (value.kind === "ready" || value.kind === "pending") {
      return { kind: value.kind, key: value.key };
    }
    if (
      value.kind === "received" &&
      "paymentId" in value &&
      typeof value.paymentId === "string"
    ) {
      return { kind: "received", key: value.key, paymentId: value.paymentId };
    }
  } catch {
    // A damaged payment record must never authorize another charge.
  }
  return null;
}

export function paymentOutcome(
  value: unknown,
):
  | { kind: "received"; paymentId: string }
  | { kind: "not_charged"; message: string }
  | { kind: "unknown" } {
  if (typeof value !== "object" || value === null) return { kind: "unknown" };
  if (
    "paymentId" in value &&
    typeof value.paymentId === "string" &&
    value.paymentId
  ) {
    return { kind: "received", paymentId: value.paymentId };
  }
  if ("outcome" in value && value.outcome === "not_charged") {
    return {
      kind: "not_charged",
      message:
        "error" in value && typeof value.error === "string"
          ? value.error
          : "Payment was not taken. Please check your details and try again.",
    };
  }
  return { kind: "unknown" };
}
