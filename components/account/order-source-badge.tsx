import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { formatOrderSource } from "@/lib/commerce/format";
import type { PortalOrderSummary } from "@/lib/payload/commerce-types";

export function OrderSourceBadge({
  order,
}: {
  order: Pick<PortalOrderSummary, "source" | "paymentMethodTitle">;
}) {
  const label = formatOrderSource(order.source, order.paymentMethodTitle);

  return (
    <Badge variant={order.source === "square_sandbox" ? "warning" : "neutral"}>
      {label}
    </Badge>
  );
}

export function OrderSourceLegend() {
  return (
    <p className="font-display text-xs text-muted">
      All checkout and imported orders share one history — including Square
      sandbox test payments.{" "}
      <Link href="/account/patterns" className="text-primary hover:underline">
        View ordering patterns
      </Link>
    </p>
  );
}
