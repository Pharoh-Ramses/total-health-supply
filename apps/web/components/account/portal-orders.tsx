import Link from "next/link";
import type { FunctionReturnType } from "convex/server";
import { api } from "@ths/backend/api";
export function PortalOrders({
  orders,
}: {
  orders: FunctionReturnType<typeof api.account.orders>["page"];
}) {
  if (!orders.length)
    return (
      <p className="rounded-xl border border-dashed border-border p-8 text-ink-secondary">
        No orders yet. Your practice’s orders will appear here.
      </p>
    );
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
      {orders.map((order) => (
        <li
          key={order._id}
          className="flex flex-wrap items-center justify-between gap-4 p-5"
        >
          <div>
            <Link
              className="font-display font-semibold text-primary hover:underline"
              href={`/account/orders/${order._id}`}
            >
              {order.orderNumber}
            </Link>
            <p className="mt-1 text-sm text-ink-secondary">
              {new Date(order.createdAt).toLocaleDateString("en-US")} ·{" "}
              {order.itemCount} items · {order.status}
            </p>
            <p className="mt-1 text-xs text-muted">
              Placed by {order.placedBy.isMe ? "you" : order.placedBy.name}
            </p>
          </div>
          <div className="text-right">
            <p className="font-semibold">
              {new Intl.NumberFormat("en-US", {
                style: "currency",
                currency: order.currency,
              }).format(order.total)}
            </p>
            <Link
              href={`/account/orders/${order._id}/invoice`}
              className="mt-2 inline-block text-sm text-primary hover:underline"
            >
              Invoice {order.invoiceNumber ?? order.orderNumber}
            </Link>
          </div>
        </li>
      ))}
    </ul>
  );
}
