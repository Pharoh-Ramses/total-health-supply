"use client";

import { useMutation, useQuery } from "convex/react";
import { FormEvent, useState } from "react";

import { api } from "@ths/backend/api";

export default function ClientsPage() {
  const clients = useQuery(api.clients.list, {});
  const upsert = useMutation(api.clients.upsert);
  const setPrice = useMutation(api.clients.setWholesalePrice);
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
    const form = new FormData(event.currentTarget);
    try {
      await setPrice({
        clientSlug,
        sku: String(form.get("sku") ?? ""),
        unitPrice: Number(form.get("unitPrice")),
      });
      setStatus("Wholesale price saved.");
      event.currentTarget.reset();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Price failed.");
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-semibold">Wholesale clients</h1>
        <p className="mt-2 max-w-2xl text-ink-secondary">
          Each client has their own storefront. They take payment however they want
          and set their own retail. We invoice at these wholesale prices.
        </p>
      </div>

      <form onSubmit={onClient} className="grid gap-3 rounded-lg border border-border bg-surface p-5 sm:grid-cols-2">
        <input name="slug" required placeholder="slug" className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm" />
        <input name="name" required placeholder="Name" className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm" />
        <input name="packingSlipName" placeholder="Packing slip name" className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm" />
        <input name="contactEmail" placeholder="Email" className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm" />
        <label className="flex items-center gap-2 font-display text-sm">
          <input type="checkbox" name="listsOtc" defaultChecked /> OTC
        </label>
        <label className="flex items-center gap-2 font-display text-sm">
          <input type="checkbox" name="listsProviderOnly" /> Provider-only
        </label>
        <label className="flex items-center gap-2 font-display text-sm sm:col-span-2">
          <input type="checkbox" name="hideSupplierIdentity" /> White-label packing slip
        </label>
        <button className="h-10 w-fit rounded-md bg-primary px-4 font-display text-sm font-medium text-bg">
          Save client
        </button>
      </form>

      <ul className="grid gap-3 sm:grid-cols-2">
        {(clients ?? []).map((client) => (
          <li key={client._id} className="rounded-lg border border-border p-4">
            <button
              type="button"
              onClick={() => setClientSlug(client.slug)}
              className="text-left"
            >
              <p className="font-display font-semibold">{client.name}</p>
              <p className="mt-1 font-display text-sm text-muted">{client.slug}</p>
              <p className="mt-2 text-sm text-ink-secondary">
                {client.hideSupplierIdentity ? "White-label" : "THS branded"} ·{" "}
                {client.listsProviderOnly ? "OTC + provider" : "OTC only"}
              </p>
            </button>
          </li>
        ))}
      </ul>

      <section>
        <h2 className="font-display text-xl font-semibold">
          Wholesale list · {clientSlug}
        </h2>
        <form onSubmit={onPrice} className="mt-4 flex flex-wrap gap-3">
          <input name="sku" required placeholder="SKU" className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm" />
          <input name="unitPrice" type="number" min={0} step="0.01" required placeholder="Wholesale $" className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm" />
          <button className="h-10 rounded-md bg-primary px-4 font-display text-sm font-medium text-bg">
            Set price
          </button>
        </form>
        {status ? <p className="mt-3 font-display text-sm text-ink-secondary">{status}</p> : null}
        <table className="mt-4 w-full text-left font-display text-sm">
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
      </section>
    </div>
  );
}
