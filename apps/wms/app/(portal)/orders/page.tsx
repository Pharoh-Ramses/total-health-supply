"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRef } from "react";
import { api } from "@ths/backend/api";
import { OrdersSwitch } from "@/components/orders-switch";
import { Pager, usePagedQuery } from "@/components/paging";
import { useToday } from "@/components/rx-review";
import {
  Badge,
  Empty,
  PageHeader,
  Table,
  Tabs,
  linkClass,
  secondaryButton,
  when,
} from "@/components/ui";
import { calendarDay } from "@/lib/rx-approval";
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
  const page = usePagedQuery(
    api.fulfillment.ordersPage,
    { ...(queue ? { queue } : {}) },
    { size: 50 },
  );
  const today = useToday();
  const top = useRef<HTMLDivElement>(null);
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
      {page.rows === undefined ? (
        <Empty>Loading orders…</Empty>
      ) : page.rows.length === 0 ? (
        <Empty>
          {page.number === 1 ? "No orders in this view." : "No more orders."}
        </Empty>
      ) : (
        <div
          ref={top}
          aria-busy={page.status === "loading"}
          className={`transition-opacity duration-150 ${page.status === "loading" ? "opacity-60" : ""}`}
        >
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
            {page.rows.map((o) => (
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
                <td className="pr-4">
                  {o.paymentStatus}
                  {o.paymentTerms && (
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                      <span>
                        Net {o.paymentTerms.netDays} · Due{" "}
                        {calendarDay(o.paymentTerms.dueDay, today)}
                      </span>
                      {o.paymentStatus !== "paid" &&
                        o.status !== "cancelled" &&
                        o.paymentTerms.dueDay < today && (
                          <Badge tone="caution">Past due</Badge>
                        )}
                    </span>
                  )}
                  {o.invoiceNumber && (
                    <span className="block text-xs text-muted">
                      Invoice {o.invoiceNumber}
                    </span>
                  )}
                </td>
                <td className="pr-4">
                  {o.queue.replaceAll("_", " ")}
                  <span className="block text-xs">{o.exception?.message}</span>
                </td>
                <td className="pr-4">
                  {o.units}
                  {o.status !== "cancelled" &&
                    o.status !== "shipped" &&
                    o.unmet > 0 &&
                    ` (${o.unmet} awaiting stock)`}
                </td>
                <td>{when(o._creationTime)}</td>
              </tr>
            ))}
          </Table>
        </div>
      )}
      <Pager list={page} noun={["order", "orders"]} top={top} />
    </div>
  );
}
