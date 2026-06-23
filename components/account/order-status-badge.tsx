import { Badge } from "@/components/ui/badge";
import {
  formatOrderStatus,
  orderStatusVariant,
} from "@/lib/commerce/format";

export function OrderStatusBadge({ status }: { status: string }) {
  return (
    <Badge variant={orderStatusVariant(status)}>
      {formatOrderStatus(status)}
    </Badge>
  );
}
