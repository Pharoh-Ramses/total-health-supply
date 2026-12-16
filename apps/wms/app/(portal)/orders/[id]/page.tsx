"use client";
import { useQuery } from "convex/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import { useToday } from "@/components/rx-review";
import { useStaffName } from "@/components/staff-directory";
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
  when,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import {
  METHOD_LABELS,
  classCounts,
  licenseText,
  type EligibilityRecord,
} from "@/lib/eligibility";
import { calendarDay } from "@/lib/rx-approval";
import { shipstationHandoffStatus } from "@/lib/shipstation-status";
import { SKU_CLASS_LABELS } from "@/lib/sku-class";

const cancellationMessages = {
  payment_in_flight:
    "Cancellation paused. The automatic payment needs reconciliation in Square before you can cancel.",
  shipstation_in_flight:
    "Cancellation paused. Check the ShipStation handoff before trying again.",
  needs_shipstation_void:
    "Void the shipment and any label in ShipStation, then record the confirmation here.",
  already_cancelled: "This order was already cancelled.",
  cancelled: "Order cancelled.",
};

function Eligibility({ record }: { record: EligibilityRecord | null }) {
  const nameOf = useStaffName();
  const today = useToday();
  if (!record) {
    return (
      <Empty>
        No eligibility record. This order was placed before checkout began
        keeping one.
      </Empty>
    );
  }
  return (
    <dl className="grid gap-4 font-display text-sm sm:grid-cols-2">
      <Fact label="Payment method">{METHOD_LABELS[record.method]}</Fact>
      <Fact label="Ship-to state">{record.shipToState}</Fact>
      <Fact label="Lines">
        {classCounts(record.lines)}
        <span className="mt-0.5 block text-xs text-muted">
          {record.lines
            .map((line) => `${line.sku} ${SKU_CLASS_LABELS[line.class]}`)
            .join(" · ")}
        </span>
      </Fact>
      <Fact label="License">
        {record.license
          ? licenseText(record.license, nameOf, today)
          : "None"}
      </Fact>
      <Fact label="Recorded">{when(record.decidedAt)}</Fact>
    </dl>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-ink">{children}</dd>
    </div>
  );
}

export default function OrderDetail() {
  const { id } = useParams<{ id: Id<"fulfillmentOrders"> }>();
  const data = useQuery(api.fulfillment.orderDetail, { orderId: id });
  const today = useToday();
  const command = useCommand();
  if (data === undefined) return <Empty>Loading order…</Empty>;
  if (!data) return <Empty>Order not found.</Empty>;
  const o = data.order;
  const closed = o.status === "shipped" || o.status === "cancelled";
  const sent = data.legacySent || data.job?.state.kind === "created";
  const needsVoid =
    (!closed && o.exception?.kind === "needs_shipstation_void") ||
    (o.status === "cancelled" && o.exception?.kind === "created_after_cancel");
  const terms = o.paymentTerms ?? null;
  const pastDue =
    terms !== null &&
    o.paymentStatus !== "paid" &&
    o.status !== "cancelled" &&
    terms.dueDay < today;
  return (
    <div className="space-y-8">
      <PageHeader title={data.storefrontOrderNumber ?? o.externalOrderId}>
        {data.storefrontName} · {o.paymentStatus ?? "unpaid"} ·{" "}
        {data.view.queue.replaceAll("_", " ")}
        {data.paymentMethodTitle && ` · ${data.paymentMethodTitle}`}
        {terms &&
          ` · Due ${calendarDay(terms.dueDay, today)}${pastDue ? " (past due)" : ""}`}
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
          ...(closed ? [] : ["Reserved", "Awaiting stock"]),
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
            {!closed && (
              <>
                <td className="pr-4">{l.reserved}</td>
                <td className="pr-4">{l.unmet}</td>
              </>
            )}
            <td className="pr-4">
              {money(l.sellUnitPrice ?? l.wholesaleUnitPrice)}
            </td>
            <td>{l.weightOz ?? "Missing"}</td>
          </tr>
        ))}
      </Table>
      {data.storefrontOrderNumber !== null && (
        <Section title="Eligibility">
          <Eligibility record={data.eligibility} />
        </Section>
      )}
      <Section title="Shipping">
        <p className="text-sm">
          ShipStation handoff is{" "}
          {shipstationHandoffStatus({
            jobKind: data.job?.state.kind,
            legacySent: data.legacySent,
            paid: o.paymentStatus === "paid",
            releasedForFulfillment:
              o.paymentStatus === "paid" || terms !== null,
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
            {s.state?.replaceAll("_", " ") ?? "Legacy tracking"} ·{" "}
            {s.carrierCode} · {s.trackingNumber ?? "No tracking number"}
          </p>
        ))}
        {!closed && (
          <div className="flex flex-wrap gap-3">
            <button
              className={secondaryButton}
              disabled={
                command.busy ||
                sent ||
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
              disabled={command.busy || !data.view.sendable || !sent}
              onClick={() =>
                command.run(
                  "order.markDispatched",
                  { orderId: id },
                  ({ kind }) =>
                    kind === "already_dispatched"
                      ? "This order was already dispatched. Stock is unchanged."
                      : "Dispatched. Stock was consumed once.",
                )
              }
            >
              Mark dispatched
            </button>
          </div>
        )}
      </Section>
      {o.paymentStatus !== "paid" && o.status !== "cancelled" && (
        <Section title="Confirm payment received">
          <p className="text-sm">
            {terms && data.invoice
              ? `Invoice ${data.invoice.number} for ${money(data.invoice.total)} is billed on Net ${terms.netDays} terms (due ${calendarDay(terms.dueDay, today)}${pastDue ? ", past due" : ""}). This order releases for shipment before payment arrives; confirm payment here once the transfer clears to free up the client's credit limit.`
              : data.invoice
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
                ({ kind }) =>
                  kind === "already_paid"
                    ? "Payment was already confirmed. The original evidence is unchanged."
                    : "Payment confirmed with your audit note.",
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
      {(!closed || needsVoid) && (
        <Section
          title={needsVoid ? "Confirm ShipStation void" : "Cancel order"}
        >
          <p className="text-sm">
            {needsVoid
              ? "Confirm only after you have voided the shipment and any label in ShipStation."
              : "If ShipStation has the shipment, you must void it and any label there before the WMS releases stock."}
          </p>
          {needsVoid ? (
            <form
              className="flex flex-wrap gap-3 items-end"
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                await command.run(
                  "order.confirmVoided",
                  { orderId: id, note: String(f.get("note")) },
                  ({ kind }) =>
                    kind === "cancelled"
                      ? "ShipStation void confirmed and order cancelled."
                      : cancellationMessages[kind],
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
          ) : (
            <button
              className={secondaryButton}
              disabled={command.busy}
              onClick={() =>
                command.run(
                  "order.cancel",
                  { orderId: id },
                  ({ kind }) => cancellationMessages[kind],
                )
              }
            >
              Cancel order
            </button>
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
