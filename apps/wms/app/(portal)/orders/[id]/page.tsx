"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";

import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";

export default function OrderDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const orderId = routeId(params.id);
  const order = useQuery(api.fulfillment.get, orderId ? { orderId } : "skip");
  const shipments = useQuery(
    api.shipments.getShipments,
    orderId ? { orderId } : "skip",
  );
  const invoice = useQuery(api.invoices.getByOrder, orderId ? { orderId } : "skip");
  const qboRows = useQuery(
    api.qbo.itemIdsForSkus,
    order && order.lines.length > 0
      ? { skus: order.lines.map((line) => line.sku) }
      : "skip",
  );
  const ship = useMutation(api.fulfillment.ship);
  const cancel = useMutation(api.fulfillment.cancel);
  const markPaid = useMutation(api.payments.markPaid);
  const createDraft = useMutation(api.invoices.createDraft);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setStatus(null);
    try {
      await action();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  if (!orderId) {
    return <p className="font-display text-sm text-ink-secondary">Order not found.</p>;
  }
  if (order === undefined) {
    return <p className="font-display text-sm text-ink-secondary">Loading…</p>;
  }
  if (order === null) {
    return <p className="font-display text-sm text-ink-secondary">Order not found.</p>;
  }

  const qboBySku = new Map((qboRows ?? []).map((row) => [row.sku, row.qboItemId]));
  const canFulfill = order.status !== "shipped" && order.status !== "cancelled";
  const shipStationKey = order.shipstationOrderKey || order.externalOrderId;

  return (
    <div className="space-y-8">
      <div>
        <Link href="/orders" className="font-display text-sm text-primary">
          All orders
        </Link>
        <h1 className="mt-2 font-display text-3xl font-semibold">{order.externalOrderId}</h1>
        <p className="mt-2 text-ink-secondary">
          {order.storefront?.name ?? "Unknown storefront"}. QuickBooks quantity at
          order time is reserved to ship. The rest is purchased.
        </p>
      </div>

      <section className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-lg border border-border bg-surface p-5">
          <h2 className="font-display font-semibold">Ship to</h2>
          <div className="mt-2 text-sm">
            <p>{order.shipToName}</p>
            <p>{order.shipToAddress1}</p>
            {order.shipToAddress2 ? <p>{order.shipToAddress2}</p> : null}
            <p>
              {order.shipToCity}, {order.shipToState} {order.shipToPostcode}
            </p>
            <p>{order.shipToCountry}</p>
          </div>
          {order.packingSlipName ? (
            <p className="mt-3 font-display text-xs text-muted">
              Packing slip: {order.packingSlipName}
            </p>
          ) : null}
        </div>
        <dl className="grid gap-4 rounded-lg border border-border bg-surface p-5 sm:grid-cols-2 lg:col-span-2">
          <Meta label="Channel" value={order.channel ?? "—"} />
          <Meta label="Payment" value={order.paymentStatus ?? "—"} />
          <Meta label="Status" value={order.status} />
          <Meta label="Wholesale" value={money(order.wholesaleTotal)} />
          <Meta
            label="Sell total"
            value={typeof order.sellTotal === "number" ? money(order.sellTotal) : "—"}
          />
          {order.shipstationOrderId != null ? (
            <div>
              <dt className="font-display text-xs font-medium text-muted">
                ShipStation
              </dt>
              <dd className="mt-1">
                <a
                  href={`https://ship.shipstation.com/orders/all-orders-search-result?quickSearch=${encodeURIComponent(shipStationKey)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary underline-offset-2 hover:underline"
                >
                  Open in ShipStation
                </a>
              </dd>
            </div>
          ) : null}
        </dl>
      </section>

      <div className="flex flex-wrap gap-2">
        {canFulfill ? (
          <>
            <button
              type="button"
              disabled={busy}
              className="h-10 rounded-md bg-primary px-4 font-display text-sm font-medium text-bg hover:bg-primary-hover disabled:opacity-60"
              onClick={() =>
                run(async () => {
                  await ship({ orderId: order._id });
                  setStatus("Marked shipped.");
                })
              }
            >
              Mark shipped
            </button>
            <button
              type="button"
              disabled={busy}
              className="h-10 rounded-md border border-border px-4 font-display text-sm font-medium disabled:opacity-60"
              onClick={() =>
                run(async () => {
                  await cancel({ orderId: order._id });
                  setStatus("Order cancelled.");
                })
              }
            >
              Cancel
            </button>
          </>
        ) : null}
        {order.paymentStatus !== "paid" ? (
          <button
            type="button"
            disabled={busy}
            className="h-10 rounded-md border border-border px-4 font-display text-sm font-medium disabled:opacity-60"
            onClick={() =>
              run(async () => {
                await markPaid({ orderId: order._id });
                setStatus("Marked paid.");
              })
            }
          >
            Mark paid
          </button>
        ) : null}
        <button
          type="button"
          disabled={busy}
          className="h-10 rounded-md border border-border bg-bg px-4 font-display text-sm font-medium disabled:opacity-60"
          onClick={() =>
            run(async () => {
              await createDraft({ orderId: order._id });
              router.push(`/orders/${order._id}/invoice`);
            })
          }
        >
          {invoice ? "View invoice" : "Generate invoice"}
        </button>
      </div>
      {status ? (
        <p role="status" className="font-display text-sm text-ink-secondary">
          {status}
        </p>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full text-left font-display text-sm">
          <thead className="border-b border-border text-muted">
            <tr>
              <th className="py-2 pr-4 font-medium">SKU</th>
              <th className="py-2 pr-4 font-medium">Title</th>
              <th className="py-2 pr-4 font-medium">QB at order</th>
              <th className="py-2 pr-4 font-medium">Ship</th>
              <th className="py-2 pr-4 font-medium">Procure</th>
              <th className="py-2 font-medium">Purchasing</th>
            </tr>
          </thead>
          <tbody>
            {order.lines.map((line) => {
              const task = order.procurementTasks.find((row) => row.lineId === line._id);
              const qboItemId = qboBySku.get(line.sku);
              return (
                <tr key={line._id} className="border-b border-border align-top">
                  <td className="py-3 pr-4">
                    <Link
                      href={`/inventory?sku=${encodeURIComponent(line.sku)}`}
                      className="font-medium text-primary underline-offset-2 hover:underline"
                    >
                      {line.sku}
                    </Link>
                    {qboRows === undefined ? (
                      <span className="mt-1 block text-xs text-muted">QuickBooks</span>
                    ) : (
                      <a
                        href={quickBooksItemHref(qboItemId ?? null)}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 block text-xs text-primary underline-offset-2 hover:underline"
                      >
                        QuickBooks
                      </a>
                    )}
                  </td>
                  <td className="py-3 pr-4">{line.title}</td>
                  <td className="py-3 pr-4">{line.qbOnHandAtOrder ?? "—"}</td>
                  <td className="py-3 pr-4">{line.shipQty ?? "—"}</td>
                  <td className="py-3 pr-4">{line.procureQty ?? "—"}</td>
                  <td className="py-3">
                    {task?.status ?? "—"}
                    {task?.note ? (
                      <span className="mt-1 block text-xs text-muted">{task.note}</span>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <section className="space-y-3">
        <h2 className="font-display text-xl font-semibold">Shipments</h2>
        {shipments === undefined ? (
          <p className="font-display text-sm text-ink-secondary">Loading shipments…</p>
        ) : shipments.length === 0 ? (
          <p className="font-display text-sm text-ink-secondary">No shipments yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left font-display text-sm">
              <thead className="border-b border-border text-muted">
                <tr>
                  <th className="py-2 pr-4 font-medium">Carrier</th>
                  <th className="py-2 pr-4 font-medium">Tracking</th>
                  <th className="py-2 pr-4 font-medium">Ship date</th>
                  <th className="py-2 font-medium">Voided</th>
                </tr>
              </thead>
              <tbody>
                {shipments.map((shipment) => (
                  <tr key={shipment._id} className="border-b border-border">
                    <td className="py-3 pr-4">{shipment.carrierCode ?? "—"}</td>
                    <td className="py-3 pr-4">{shipment.trackingNumber ?? "—"}</td>
                    <td className="py-3 pr-4">{shipment.shipDate ?? "—"}</td>
                    <td className="py-3">{shipment.voided ? "Yes" : "No"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function routeId(value: string | string[] | undefined): Id<"fulfillmentOrders"> | undefined {
  const id = typeof value === "string" ? value : Array.isArray(value) ? value[0] : undefined;
  if (!id) return undefined;
  return id as Id<"fulfillmentOrders">;
}

function quickBooksItemHref(qboItemId: string | null) {
  if (qboItemId) {
    return `https://qbo.intuit.com/app/item?itemId=${encodeURIComponent(qboItemId)}`;
  }
  return "https://qbo.intuit.com/app/items";
}

function money(amount: number) {
  return `$${amount.toFixed(2)}`;
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-display text-xs font-medium text-muted">
        {label}
      </dt>
      <dd className="mt-1 font-display">{value}</dd>
    </div>
  );
}
