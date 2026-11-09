"use client";

import { useQuery } from "convex/react";
import { FormEvent, useState } from "react";

import { api } from "@ths/backend/api";
import { runCommand } from "@/lib/actions";
import type { WmsCommandArgs } from "@/lib/wms-command";

export default function ClientsPage() {
  const clients = useQuery(api.clients.list, {});
  async function upsert(args: WmsCommandArgs<"client.upsert">) {
    const result = await runCommand("client.upsert", args);
    if (!result.ok) throw new Error(result.message);
  }
  async function setPrice(args: {
    clientSlug: string;
    sku: string;
    unitPrice: number;
  }) {
    const result = await runCommand("client.setWholesalePrice", args);
    if (!result.ok) throw new Error(result.message);
  }
  const [clientSlug, setClientSlug] = useState("ths");
  const prices = useQuery(api.clients.pricesForClient, { clientSlug });
  const [status, setStatus] = useState<string | null>(null);

  async function onClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await upsert({
        slug: String(form.get("slug") ?? ""),
        name: String(form.get("name") ?? ""),
        listsOtc: form.get("listsOtc") === "on",
        listsProviderOnly: form.get("listsProviderOnly") === "on",
        packingSlipName: String(form.get("packingSlipName") ?? "") || undefined,
        hideSupplierIdentity: form.get("hideSupplierIdentity") === "on",
        contactEmail: String(form.get("contactEmail") ?? "") || undefined,
      });
      setStatus("Client saved.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Save failed.");
    }
  }

  async function onPrice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    try {
      await setPrice({
        clientSlug,
        sku: String(form.get("sku") ?? ""),
        unitPrice: Number(form.get("unitPrice")),
      });
      setStatus("Wholesale price saved.");
      element.reset();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Price failed.");
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-semibold">
          Wholesale clients
        </h1>
        <p className="mt-2 max-w-2xl text-ink-secondary">
          Each client has their own storefront. They take payment however they
          want and set their own retail. We invoice at these wholesale prices.
        </p>
      </div>

      <form
        onSubmit={onClient}
        className="grid gap-3 rounded-lg border border-border bg-surface p-5 sm:grid-cols-2"
      >
        <Field name="slug" label="Slug" required />
        <Field name="name" label="Name" required />
        <Field name="packingSlipName" label="Packing slip name" />
        <Field name="contactEmail" label="Email" type="email" />
        <label className="flex items-center gap-2 font-display text-sm">
          <input type="checkbox" name="listsOtc" defaultChecked /> OTC
        </label>
        <label className="flex items-center gap-2 font-display text-sm">
          <input type="checkbox" name="listsProviderOnly" /> Provider-only
        </label>
        <label className="flex items-center gap-2 font-display text-sm sm:col-span-2">
          <input type="checkbox" name="hideSupplierIdentity" /> White-label
          packing slip
        </label>
        <button className="h-10 w-fit rounded-md bg-primary px-4 font-display text-sm font-medium text-bg hover:bg-primary-hover">
          Save client
        </button>
      </form>

      {clients === undefined ? (
        <p className="font-display text-sm text-ink-secondary">Loading…</p>
      ) : clients.length === 0 ? (
        <p className="font-display text-sm text-ink-secondary">
          No wholesale clients yet.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {clients.map((client) => (
            <li
              key={client._id}
              className={[
                "rounded-lg border p-4",
                client.slug === clientSlug
                  ? "border-primary bg-primary-subtle"
                  : "border-border",
              ].join(" ")}
            >
              <button
                type="button"
                aria-pressed={client.slug === clientSlug}
                onClick={() => setClientSlug(client.slug)}
                className="w-full text-left"
              >
                <p className="font-display font-semibold">{client.name}</p>
                <p className="mt-1 font-display text-sm text-muted">
                  {client.slug}
                </p>
                <p className="mt-2 text-sm text-ink-secondary">
                  {client.hideSupplierIdentity ? "White-label" : "THS branded"}{" "}
                  · {client.listsProviderOnly ? "OTC + provider" : "OTC only"}
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}

      <section>
        <h2 className="font-display text-xl font-semibold">
          Wholesale list · {clientSlug}
        </h2>
        <form
          onSubmit={onPrice}
          className="mt-4 flex flex-wrap items-end gap-3"
        >
          <Field name="sku" label="SKU" required />
          <Field
            name="unitPrice"
            label="Wholesale price"
            type="number"
            min={0}
            step="0.01"
            required
          />
          <button className="h-10 rounded-md bg-primary px-4 font-display text-sm font-medium text-bg hover:bg-primary-hover">
            Set price
          </button>
        </form>
        {status ? (
          <p className="mt-3 font-display text-sm text-ink-secondary">
            {status}
          </p>
        ) : null}
        {prices === undefined ? (
          <p className="mt-4 font-display text-sm text-ink-secondary">
            Loading prices…
          </p>
        ) : prices.length === 0 ? (
          <p className="mt-4 font-display text-sm text-ink-secondary">
            No wholesale prices for {clientSlug} yet.
          </p>
        ) : (
          <table className="mt-4 w-full text-left font-display text-sm tabular-nums">
            <thead className="border-b border-border text-muted">
              <tr>
                <th className="py-2 pr-4 font-medium">SKU</th>
                <th className="py-2 pr-4 font-medium">Title</th>
                <th className="py-2 font-medium">Wholesale</th>
              </tr>
            </thead>
            <tbody>
              {(prices ?? []).map((row) => (
                <tr key={row._id} className="border-b border-border">
                  <td className="py-3 pr-4 font-medium">{row.sku}</td>
                  <td className="py-3 pr-4">{row.title}</td>
                  <td className="py-3">${row.unitPrice.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function Field({
  name,
  label,
  required,
  type,
  min,
  step,
}: {
  name: string;
  label: string;
  required?: boolean;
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
        type={type}
        min={min}
        step={step}
        className="h-10 w-full rounded-md border border-border bg-bg px-3 font-display text-sm"
      />
    </label>
  );
}
