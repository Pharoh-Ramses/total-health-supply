"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { FormEvent, useState } from "react";

import { api } from "@ths/backend/api";

const inputClass =
  "h-10 rounded-md border border-border bg-bg px-3 font-display text-sm";

export default function OrdersPage() {
  const orders = useQuery(api.fulfillment.list, {});
  const submit = useMutation(api.fulfillment.submit);
  const [status, setStatus] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      await submit({
        storefrontSlug: String(data.get("storefrontSlug") ?? "northside"),
        externalOrderId: String(data.get("externalOrderId") ?? ""),
        shipToName: String(data.get("shipToName") ?? ""),
        shipToAddress1: String(data.get("shipToAddress1") ?? ""),
        shipToCity: String(data.get("shipToCity") ?? ""),
        shipToState: String(data.get("shipToState") ?? ""),
        shipToPostcode: String(data.get("shipToPostcode") ?? ""),
        items: [
          {
            sku: String(data.get("sku") ?? ""),
            quantity: Number(data.get("quantity")),
          },
        ],
      });
      setStatus(
        "Order saved. QuickBooks on-hand decides what is reserved and what is purchased.",
      );
      form.reset();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Submit failed.");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold">Orders</h1>
        <p className="mt-2 max-w-2xl text-ink-secondary">
          Orders reserve QuickBooks quantity and purchase the rest. A manual order
          starts on channel manual with payment unpaid.
        </p>
      </div>

      <form
        onSubmit={onSubmit}
        className="grid gap-3 rounded-lg border border-border bg-surface p-5 sm:grid-cols-2"
      >
        <Field name="storefrontSlug" label="Storefront" defaultValue="northside" />
        <Field name="externalOrderId" label="Their order ID" required />
        <Field name="shipToName" label="Ship-to name" required />
        <Field name="shipToAddress1" label="Address" required />
        <Field name="shipToCity" label="City" required />
        <Field name="shipToState" label="State" required />
        <Field name="shipToPostcode" label="ZIP" required />
        <Field name="sku" label="SKU" required defaultValue="GLV-NIT-300" />
        <Field name="quantity" label="Quantity" type="number" min={1} defaultValue="1" required />
        <div className="sm:col-span-2">
          <button className="h-10 w-fit rounded-md bg-primary px-4 font-display text-sm font-medium text-bg hover:bg-primary-hover">
            Create order
          </button>
          <p className="mt-2 font-display text-xs text-muted">
            Channel manual · Payment unpaid
          </p>
        </div>
      </form>
      {status ? (
        <p role="status" className="font-display text-sm text-ink-secondary">
          {status}
        </p>
      ) : null}

      {orders === undefined ? (
        <p className="font-display text-sm text-ink-secondary">Loading…</p>
      ) : orders.length === 0 ? (
        <p className="font-display text-sm text-ink-secondary">No orders yet.</p>
      ) : (
      <div className="overflow-x-auto">
        <table className="w-full text-left font-display text-sm tabular-nums">
          <thead className="border-b border-border text-muted">
            <tr>
              <th className="py-2 pr-4 font-medium">External ID</th>
              <th className="py-2 pr-4 font-medium">Storefront</th>
              <th className="py-2 pr-4 font-medium">Ship to</th>
              <th className="py-2 pr-4 font-medium">Channel</th>
              <th className="py-2 pr-4 font-medium">Payment</th>
              <th className="py-2 pr-4 font-medium">Plan</th>
              <th className="py-2 pr-4 font-medium">Status</th>
              <th className="py-2 font-medium">Wholesale</th>
            </tr>
          </thead>
          <tbody>
            {(orders ?? []).map((order) => {
              const plan = planSummary(order.lines);
              return (
                <tr key={order._id} className="border-b border-border align-top">
                  <td className="py-3 pr-4 font-medium">
                    <Link
                      href={`/orders/${order._id}`}
                      className="text-primary underline-offset-2 hover:underline"
                    >
                      {order.externalOrderId}
                    </Link>
                  </td>
                  <td className="py-3 pr-4">{order.storefrontName}</td>
                  <td className="py-3 pr-4">
                    {order.shipToName}
                    <br />
                    {order.shipToCity}, {order.shipToState}
                  </td>
                  <td className="py-3 pr-4">{order.channel ?? "—"}</td>
                  <td className="py-3 pr-4">{order.paymentStatus ?? "—"}</td>
                  <td className="py-3 pr-4">
                    {plan.label}
                    {plan.ship > 0 || plan.procure > 0 ? (
                      <span className="mt-1 block text-xs text-muted">
                        {plan.ship} ship · {plan.procure} procure
                      </span>
                    ) : null}
                  </td>
                  <td className="py-3 pr-4">{order.status}</td>
                  <td className="py-3">${order.wholesaleTotal.toFixed(2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}

function Field({
  name,
  label,
  required,
  defaultValue,
  type,
  min,
}: {
  name: string;
  label: string;
  required?: boolean;
  defaultValue?: string;
  type?: string;
  min?: number;
}) {
  return (
    <label className="block font-display text-sm">
      <span className="mb-1 block text-ink-secondary">{label}</span>
      <input
        name={name}
        required={required}
        defaultValue={defaultValue}
        type={type}
        min={min}
        className={`${inputClass} w-full`}
      />
    </label>
  );
}

function planSummary(
  lines: Array<{ shipQty?: number; procureQty?: number }>,
): { label: string; ship: number; procure: number } {
  let ship = 0;
  let procure = 0;
  for (const line of lines) {
    ship += line.shipQty ?? 0;
    procure += line.procureQty ?? 0;
  }
  const label =
    ship > 0 && procure > 0 ? "Mixed" : procure > 0 ? "Procure" : ship > 0 ? "Ship" : "—";
  return { label, ship, procure };
}
