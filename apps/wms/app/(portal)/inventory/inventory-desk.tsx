"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { FormEvent, useState } from "react";

import { api } from "@ths/backend/api";

const inputClass =
  "h-10 w-full rounded-md border border-border bg-bg px-3 font-display text-sm";

export function InventoryDesk({ skuFilter }: { skuFilter?: string }) {
  const levels = useQuery(api.inventory.listLevels, {});
  const receive = useMutation(api.inventory.receive);
  const adjust = useMutation(api.inventory.adjust);
  const [status, setStatus] = useState<string | null>(null);
  const rows = (levels ?? []).filter((row) => !skuFilter || row.sku === skuFilter);

  async function onReceive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      await receive({
        sku: String(data.get("sku") ?? ""),
        quantity: Number(data.get("quantity")),
        note: String(data.get("note") ?? "") || undefined,
      });
      setStatus("Received.");
      form.reset();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Receive failed.");
    }
  }

  async function onAdjust(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      await adjust({
        sku: String(data.get("sku") ?? ""),
        onHand: Number(data.get("onHand")),
        note: String(data.get("note") ?? "") || undefined,
      });
      setStatus("Adjusted.");
      form.reset();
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
        <form
          key={`receive-${skuFilter ?? ""}`}
          onSubmit={onReceive}
          className="space-y-3 rounded-lg border border-border bg-surface p-5"
        >
          <h2 className="font-display font-semibold">Receive</h2>
          <LabeledInput name="sku" label="SKU" required defaultValue={skuFilter ?? ""} />
          <LabeledInput name="quantity" label="Quantity" type="number" min={1} step="1" required />
          <LabeledInput name="note" label="Note" />
          <button className="h-10 rounded-md bg-primary px-4 font-display text-sm font-medium text-bg hover:bg-primary-hover">
            Receive
          </button>
        </form>
        <form
          key={`adjust-${skuFilter ?? ""}`}
          onSubmit={onAdjust}
          className="space-y-3 rounded-lg border border-border bg-surface p-5"
        >
          <h2 className="font-display font-semibold">Set on-hand</h2>
          <LabeledInput name="sku" label="SKU" required defaultValue={skuFilter ?? ""} />
          <LabeledInput name="onHand" label="On hand" type="number" min={0} step="1" required />
          <LabeledInput name="note" label="Note" />
          <button className="h-10 rounded-md border border-border bg-bg px-4 font-display text-sm font-medium hover:bg-surface">
            Adjust
          </button>
        </form>
      </div>
      {status ? (
        <p role="status" className="font-display text-sm text-ink-secondary">
          {status}
        </p>
      ) : null}
      {skuFilter ? (
        <p className="font-display text-sm text-ink-secondary">
          Showing warehouse stock for <span className="font-medium text-ink">{skuFilter}</span>.{" "}
          <Link href="/inventory" className="text-primary underline-offset-2 hover:underline">
            All inventory
          </Link>
        </p>
      ) : null}

      {levels === undefined ? (
        <p className="font-display text-sm text-ink-secondary">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="font-display text-sm text-ink-secondary">
          {skuFilter ? "No inventory row for this SKU." : "No stock rows yet. Receive a SKU to open one."}
        </p>
      ) : (
      <div className="overflow-x-auto">
      <table className="w-full text-left font-display text-sm tabular-nums">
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
          {rows.map((row) => (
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
      )}
    </div>
  );
}

function LabeledInput({
  name,
  label,
  required,
  defaultValue,
  type,
  min,
  step,
}: {
  name: string;
  label: string;
  required?: boolean;
  defaultValue?: string;
  type?: string;
  min?: number;
  step?: string;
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
        step={step}
        className={inputClass}
      />
    </label>
  );
}
