"use client";

import { useMutation, useQuery } from "convex/react";
import { FormEvent, useState } from "react";

import { api } from "@ths/backend/api";

export default function OrdersPage() {
  const orders = useQuery(api.fulfillment.list, {});
  const ship = useMutation(api.fulfillment.ship);
  const cancel = useMutation(api.fulfillment.cancel);
  const submit = useMutation(api.fulfillment.submit);
  const [status, setStatus] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await submit({
        storefrontSlug: String(form.get("storefrontSlug") ?? "northside"),
        externalOrderId: String(form.get("externalOrderId") ?? ""),
        shipToName: String(form.get("shipToName") ?? ""),
        shipToAddress1: String(form.get("shipToAddress1") ?? ""),
        shipToCity: String(form.get("shipToCity") ?? ""),
        shipToState: String(form.get("shipToState") ?? ""),
        shipToPostcode: String(form.get("shipToPostcode") ?? ""),
        items: [
          {
            sku: String(form.get("sku") ?? ""),
            quantity: Number(form.get("quantity")),
          },
        ],
      });
      setStatus("Fulfillment order reserved.");
      event.currentTarget.reset();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Submit failed.");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold">Fulfillment</h1>
        <p className="mt-2 max-w-2xl text-ink-secondary">
          Storefronts collect payment on their side, then send us a fulfillment
          order. We reserve warehouse stock and ship. White-label packing slips
          use the client name.
        </p>
      </div>

      <form
        onSubmit={onSubmit}
        className="grid gap-3 rounded-lg border border-border bg-surface p-5 sm:grid-cols-2"
      >
        <input
          name="storefrontSlug"
          defaultValue="northside"
          className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm"
        />
        <input
          name="externalOrderId"
          required
          placeholder="Their order ID"
          className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm"
        />
        <input
          name="shipToName"
          required
          placeholder="Ship-to name"
          className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm"
        />
        <input
          name="shipToAddress1"
          required
          placeholder="Address"
          className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm"
        />
        <input
          name="shipToCity"
          required
          placeholder="City"
          className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm"
        />
        <input
          name="shipToState"
          required
          placeholder="State"
          className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm"
        />
        <input
          name="shipToPostcode"
          required
          placeholder="ZIP"
          className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm"
        />
        <input
          name="sku"
          required
          placeholder="SKU"
          defaultValue="GLV-NIT-300"
          className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm"
        />
        <input
          name="quantity"
          type="number"
          min={1}
          defaultValue={1}
          className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm"
        />
        <button className="h-10 w-fit rounded-md bg-primary px-4 font-display text-sm font-medium text-bg">
          Receive client order
        </button>
      </form>
      {status ? (
        <p className="font-display text-sm text-ink-secondary">{status}</p>
      ) : null}

      <table className="w-full text-left font-display text-sm">
        <thead className="border-b border-border text-muted">
          <tr>
            <th className="py-2 pr-4 font-medium">External ID</th>
            <th className="py-2 pr-4 font-medium">Storefront</th>
            <th className="py-2 pr-4 font-medium">Ship to</th>
            <th className="py-2 pr-4 font-medium">Wholesale</th>
            <th className="py-2 pr-4 font-medium">Status</th>
            <th className="py-2 font-medium">Actions</th>
          </tr>
        </thead>
        <tbody>
          {(orders ?? []).map((order) => (
            <tr key={order._id} className="border-b border-border align-top">
              <td className="py-3 pr-4 font-medium">{order.externalOrderId}</td>
              <td className="py-3 pr-4">{order.storefrontName}</td>
              <td className="py-3 pr-4">
                {order.shipToName}
                <br />
                {order.shipToCity}, {order.shipToState}
              </td>
              <td className="py-3 pr-4">${order.wholesaleTotal.toFixed(2)}</td>
              <td className="py-3 pr-4">{order.status}</td>
              <td className="py-3">
                {order.status !== "shipped" && order.status !== "cancelled" ? (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="rounded-md bg-primary px-3 py-1.5 text-bg"
                      onClick={() => ship({ orderId: order._id })}
                    >
                      Ship
                    </button>
                    <button
                      type="button"
                      className="rounded-md border border-border px-3 py-1.5"
                      onClick={() => cancel({ orderId: order._id })}
                    >
                      Cancel
                    </button>
                  </div>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
