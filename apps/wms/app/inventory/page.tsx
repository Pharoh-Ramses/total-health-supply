"use client";

import { useMutation, useQuery } from "convex/react";
import { FormEvent, useState } from "react";

import { api } from "@ths/backend/api";

export default function InventoryPage() {
  const levels = useQuery(api.inventory.listLevels, {});
  const receive = useMutation(api.inventory.receive);
  const adjust = useMutation(api.inventory.adjust);
  const [status, setStatus] = useState<string | null>(null);

  async function onReceive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await receive({
        sku: String(form.get("sku") ?? ""),
        quantity: Number(form.get("quantity")),
        note: String(form.get("note") ?? "") || undefined,
      });
      setStatus("Received.");
      event.currentTarget.reset();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Receive failed.");
    }
  }

  async function onAdjust(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await adjust({
        sku: String(form.get("sku") ?? ""),
        onHand: Number(form.get("onHand")),
        note: String(form.get("note") ?? "") || undefined,
      });
      setStatus("Adjusted.");
      event.currentTarget.reset();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Adjust failed.");
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-semibold">Inventory</h1>
        <p className="mt-2 text-ink-secondary">
          Live stock is here. QBO is accounting, not the count the pickers trust.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <form onSubmit={onReceive} className="space-y-3 rounded-lg border border-border bg-surface p-5">
          <h2 className="font-display font-semibold">Receive</h2>
          <input name="sku" required placeholder="SKU" className="h-10 w-full rounded-md border border-border bg-bg px-3 font-display text-sm" />
          <input name="quantity" type="number" min={1} step="1" required placeholder="Qty" className="h-10 w-full rounded-md border border-border bg-bg px-3 font-display text-sm" />
          <input name="note" placeholder="Note" className="h-10 w-full rounded-md border border-border bg-bg px-3 font-display text-sm" />
          <button className="h-10 rounded-md bg-primary px-4 font-display text-sm font-medium text-bg">
            Receive
          </button>
        </form>
        <form onSubmit={onAdjust} className="space-y-3 rounded-lg border border-border bg-surface p-5">
          <h2 className="font-display font-semibold">Set on-hand</h2>
          <input name="sku" required placeholder="SKU" className="h-10 w-full rounded-md border border-border bg-bg px-3 font-display text-sm" />
          <input name="onHand" type="number" min={0} step="1" required placeholder="On hand" className="h-10 w-full rounded-md border border-border bg-bg px-3 font-display text-sm" />
          <input name="note" placeholder="Note" className="h-10 w-full rounded-md border border-border bg-bg px-3 font-display text-sm" />
          <button className="h-10 rounded-md border border-border bg-bg px-4 font-display text-sm font-medium">
            Adjust
          </button>
        </form>
      </div>
      {status ? <p className="font-display text-sm text-ink-secondary">{status}</p> : null}

      <table className="w-full text-left font-display text-sm">
        <thead className="border-b border-border text-muted">
          <tr>
            <th className="py-2 pr-4 font-medium">SKU</th>
            <th className="py-2 pr-4 font-medium">Title</th>
            <th className="py-2 pr-4 font-medium">On hand</th>
            <th className="py-2 pr-4 font-medium">Reserved</th>
            <th className="py-2 font-medium">Available</th>
          </tr>
        </thead>
        <tbody>
          {(levels ?? []).map((row) => (
            <tr key={row._id} className="border-b border-border">
              <td className="py-3 pr-4 font-medium">{row.sku}</td>
              <td className="py-3 pr-4">{row.title}</td>
              <td className="py-3 pr-4">{row.onHand}</td>
              <td className="py-3 pr-4">{row.reserved}</td>
              <td className="py-3">{row.available}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
