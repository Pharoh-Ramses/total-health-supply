"use client";
import { usePaginatedQuery } from "convex/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api } from "@ths/backend/api";
import { OrdersSwitch } from "@/components/orders-switch";
import {
  Empty,
  LoadMore,
  PageHeader,
  Table,
  Tabs,
  linkClass,
  secondaryButton,
  when,
} from "@/components/ui";
const queues = [
  "exception",
  "awaiting_payment",
  "awaiting_stock",
  "ready_to_send",
  "in_shipstation",
  "label_created",
  "dispatched",
  "cancelled",
] as const;
function queueOf(raw: string | null) {
  return queues.find((q) => q === raw);
}
export default function OrdersPage() {
  const params = useSearchParams();
  const queue = queueOf(params.get("queue"));
  const page = usePaginatedQuery(
    api.fulfillment.ordersPage,
    { ...(queue ? { queue } : {}) },
    { initialNumItems: 50 },
  );
  return (
    <div className="space-y-6">
      <PageHeader
        title="Orders"
        actions={
          <Link className={secondaryButton} href="/orders/new">
            Manual order
          </Link>
        }
      >
        Website orders and warehouse progress. Print labels in ShipStation and
        record dispatch when goods leave.
      </PageHeader>
      <OrdersSwitch current="fulfillment" />
      <Tabs
        label="Order queues"
        items={[
          { href: "/orders", label: "All", active: !queue },
          ...queues.map((q) => ({
            href: `?queue=${q}`,
            label: q.replaceAll("_", " "),
            active: q === queue,
          })),
        ]}
      />
      <p className="text-sm text-ink-secondary">
        Older orders without queue fields appear in All until the count backfill
        is completed.{" "}
        <Link className={linkClass} href="/">
          Check held website orders on Overview.
        </Link>
      </p>
      {page.status === "LoadingFirstPage" ? (
        <Empty>Loading orders…</Empty>
      ) : page.results.length === 0 ? (
        <Empty>No orders in this view.</Empty>
      ) : (
        <Table
          head={[
            "Order",
            "Customer",
            "Payment",
            "Progress",
            "Units",
            "Created",
          ]}
        >
          {page.results.map((o) => (
            <tr key={o._id} className="border-b border-border">
              <td className="py-3 pr-4">
                <Link className={linkClass} href={`/orders/${o._id}`}>
                  {o.externalOrderId}
                </Link>
                <span className="block text-xs text-muted">
                  {o.storefrontName} · {o.channel}
                </span>
              </td>
              <td className="pr-4">
                {o.shipToName}
                <span className="block text-xs text-muted">
                  {o.shipToCity}, {o.shipToState}
                </span>
              </td>
              <td className="pr-4">{o.paymentStatus}</td>
              <td className="pr-4">
                {o.queue.replaceAll("_", " ")}
                <span className="block text-xs">{o.exception?.message}</span>
              </td>
              <td className="pr-4">
                {o.units}
                {o.unmet > 0 && ` (${o.unmet} awaiting stock)`}
              </td>
              <td>{when(o._creationTime)}</td>
            </tr>
          ))}
        </Table>
      )}
      <LoadMore status={page.status} onMore={() => page.loadMore(50)} />
    </div>
  );
}
