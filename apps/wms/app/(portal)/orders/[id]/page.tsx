"use client";
import { useQuery } from "convex/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import {
  Empty,
  Field,
  NoticeLine,
  PageHeader,
  Section,
  Table,
  inputClass,
  linkClass,
  money,
  primaryButton,
  secondaryButton,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import { shipstationHandoffStatus } from "@/lib/shipstation-status";
export default function OrderDetail() {
  const { id } = useParams<{ id: Id<"fulfillmentOrders"> }>();
  const data = useQuery(api.fulfillment.orderDetail, { orderId: id });
  const command = useCommand();
  if (data === undefined) return <Empty>Loading order…</Empty>;
  if (!data) return <Empty>Order not found.</Empty>;
  const o = data.order;
  const closed = o.status === "shipped" || o.status === "cancelled";
  return (
    <div className="space-y-8">
      <PageHeader title={data.storefrontOrderNumber ?? o.externalOrderId}>
        {data.storefrontName} · {o.paymentStatus ?? "unpaid"} ·{" "}
        {data.view.queue.replaceAll("_", " ")}
        {data.paymentMethodTitle && ` · ${data.paymentMethodTitle}`}
        {data.invoice && ` · Invoice ${data.invoice.number} issued`}
      </PageHeader>
      <NoticeLine notice={command.notice} />
      {data.view.exception && (
        <p role="alert" className="rounded-lg border border-border p-4">
          {data.view.exception.message}
        </p>
      )}
      <Section title="Ship to">
        <address className="not-italic text-sm">
          {o.shipToName}
          <br />
          {o.shipToAddress1}
          <br />
          {o.shipToAddress2}
          {o.shipToAddress2 && <br />}
          {o.shipToCity}, {o.shipToState} {o.shipToPostcode}
          <br />
          {o.shipToCountry}
        </address>
      </Section>
      <Table
        head={[
          "Product",
          "Ordered",
          "Reserved",
          "Awaiting stock",
          "Unit price",
          "Weight oz",
        ]}
      >
        {data.lines.map((l) => (
          <tr key={l._id} className="border-b border-border">
            <td className="py-3 pr-4">
              <Link className={linkClass} href={`/products/${l.skuId}`}>
                {l.sku}
              </Link>
              <span className="block text-xs text-muted">{l.title}</span>
            </td>
            <td className="pr-4">{l.quantity}</td>
            <td className="pr-4">{l.reserved}</td>
            <td className="pr-4">{l.unmet}</td>
            <td className="pr-4">
              {money(l.sellUnitPrice ?? l.wholesaleUnitPrice)}
            </td>
            <td>{l.weightOz ?? "Missing"}</td>
          </tr>
        ))}
      </Table>
      <Section title="Shipping">
        <p className="text-sm">
          ShipStation handoff is{" "}
          {shipstationHandoffStatus({
            jobKind: data.job?.state.kind,
            legacySent: data.legacySent,
            paid: o.paymentStatus === "paid",
            orderStatus: o.status,
            queue: data.view.queue,
            exceptionKind: data.view.exception?.kind,
            hasUnmetStock: data.lines.some((l) => l.unmet > 0),
          })}
          . Printing happens in ShipStation. Creating a label does not dispatch
          goods.
        </p>
        {data.job?.state.kind === "rejected" && (
          <p role="alert">{data.job.state.message}</p>
        )}
        {o.shipstationOrderId && (
          <p className="text-sm">
            ShipStation shipment reference {o.shipstationOrderId}.{" "}
            <a
              href="https://ship.shipstation.com"
              target="_blank"
              rel="noreferrer"
              className={linkClass}
            >
              Open ShipStation
            </a>
          </p>
        )}
        {data.shipments.map((s) => (
          <p key={s._id} className="text-sm">
            {s.state ?? "Legacy tracking"} · {s.carrierCode} ·{" "}
            {s.trackingNumber ?? "No tracking number"}
          </p>
        ))}
        {!closed && (
          <div className="flex flex-wrap gap-3">
            <button
              className={secondaryButton}
              disabled={
                command.busy ||
                (!data.view.sendable &&
                  data.job?.state.kind !== "unknown" &&
                  data.job?.state.kind !== "rejected")
              }
              onClick={() =>
                command.run(
                  "order.retrySend",
                  { orderId: id },
                  () => "Shipment handoff queued or being checked.",
                )
              }
            >
              Send or retry ShipStation
            </button>
            <button
              className={primaryButton}
              disabled={
                command.busy ||
                !data.view.sendable ||
                (!data.legacySent && data.job?.state.kind !== "created")
              }
              onClick={() =>
                command.run(
                  "order.markDispatched",
                  { orderId: id },
                  () => "Dispatched. Stock was consumed once.",
                )
              }
            >
              Mark dispatched
            </button>
          </div>
        )}
      </Section>
      {o.paymentStatus !== "paid" && !closed && (
        <Section title="Confirm payment received">
          <p className="text-sm">
            {data.invoice
              ? `Invoice ${data.invoice.number} for ${money(data.invoice.total)} waits on a bank transfer. Confirm it once the transfer arrives, with its reference. Then it ships like a card order.`
              : "Use this only after verifying payment outside the WMS. Record the transaction reference or reconciliation evidence."}
          </p>
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              await command.run(
                "order.confirmPayment",
                { orderId: id, note: String(f.get("note")) },
                () => "Payment confirmed with your audit note.",
              );
            }}
          >
            <Field label="Payment evidence">
              <input className={inputClass} name="note" required />
            </Field>
            <button className={secondaryButton} disabled={command.busy}>
              Confirm paid
            </button>
          </form>
        </Section>
      )}
      {!closed && (
        <Section title="Cancel order">
          <p className="text-sm">
            An order already sent to ShipStation requires its shipment and any
            label to be voided there before reservations can be released.
          </p>
          <button
            className={secondaryButton}
            disabled={command.busy}
            onClick={() =>
              command.run("order.cancel", { orderId: id }, (r) =>
                r.kind === "needs_shipstation_void"
                  ? "Void the shipment in ShipStation, then record that confirmation here."
                  : r.kind === "shipstation_in_flight"
                    ? "Not cancelled. The ShipStation send has no confirmed outcome yet. Check the handoff before cancelling again."
                    : "Order cancelled.",
              )
            }
          >
            Cancel order
          </button>
          {(o.exception?.kind === "needs_shipstation_void" ||
            o.exception?.kind === "created_after_cancel") && (
            <form
              className="flex flex-wrap gap-3 items-end"
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                await command.run(
                  "order.confirmVoided",
                  { orderId: id, note: String(f.get("note")) },
                  () => "ShipStation void confirmed and order cancelled.",
                );
              }}
            >
              <Field label="Void confirmation evidence">
                <input className={inputClass} name="note" required />
              </Field>
              <button className={secondaryButton} disabled={command.busy}>
                Confirm voided in ShipStation
              </button>
            </form>
          )}
        </Section>
      )}
      <p>
        <Link className={linkClass} href={`/orders/${id}/invoice`}>
          {data.invoice ? `Invoice ${data.invoice.number}` : "Invoice"}
        </Link>{" "}
        ·{" "}
        <Link className={linkClass} href="/receiving/purchasing">
          Purchasing
        </Link>{" "}
        ·{" "}
        <Link className={linkClass} href="/orders">
          All orders
        </Link>
      </p>
    </div>
  );
}
