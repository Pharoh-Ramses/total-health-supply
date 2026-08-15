export function formatOrderDate(value: string | null | undefined): string {
  if (!value) {
    return "—";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
  }).format(date);
}

export function formatOrderStatus(status: string): string {
  return status
    .split(/[-_]/g)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function formatOrderSource(
  source: "square" | "square_sandbox" | "woocommerce" | "other",
  paymentMethodTitle?: string | null,
): string {
  switch (source) {
    case "square_sandbox":
      return "Square (Sandbox)";
    case "square":
      return "Square";
    case "woocommerce":
      return "Store order";
    default:
      return paymentMethodTitle?.trim() || "Order";
  }
}

export function orderStatusVariant(
  status: string,
): "success" | "warning" | "danger" | "neutral" | "default" {
  switch (status) {
    case "completed":
    case "shipped":
      return "success";
    case "processing":
    case "packed":
    case "on-hold":
      return "warning";
    case "cancelled":
    case "failed":
    case "refunded":
      return "danger";
    case "pending":
      return "neutral";
    default:
      return "default";
  }
}

export function membershipStatusVariant(
  status: string | null | undefined,
): "success" | "warning" | "danger" | "neutral" | "default" {
  switch (status) {
    case "active":
    case "wcm-active":
      return "success";
    case "pending":
    case "paused":
    case "wcm-paused":
      return "warning";
    case "cancelled":
    case "expired":
    case "wcm-cancelled":
    case "wcm-expired":
      return "danger";
    default:
      return "neutral";
  }
}

export function formatAddress(address: {
  firstName?: string | null;
  lastName?: string | null;
  company?: string | null;
  address1?: string | null;
  address2?: string | null;
  city?: string | null;
  state?: string | null;
  postcode?: string | null;
  country?: string | null;
} | null): string[] {
  if (!address) {
    return [];
  }

  const name = [address.firstName, address.lastName].filter(Boolean).join(" ");
  const cityLine = [address.city, address.state, address.postcode]
    .filter(Boolean)
    .join(", ");

  return [
    name,
    address.company ?? "",
    address.address1 ?? "",
    address.address2 ?? "",
    cityLine,
    address.country ?? "",
  ].filter((line) => line.trim().length > 0);
}
