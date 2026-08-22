"use client";

import { useMutation, useQuery } from "convex/react";
import { FormEvent, useState } from "react";

import { api } from "@ths/backend/api";

export default function ListingsPage() {
  const [now] = useState(() => Date.now());
  const catalog = useQuery(api.storefronts.catalog, {
    storefrontSlug: "ths",
    now,
  });
  const upsert = useMutation(api.storefronts.upsertListing);
  const [status, setStatus] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await upsert({
        storefrontSlug: "ths",
        sku: String(form.get("sku") ?? ""),
        retailPrice: Number(form.get("retailPrice")),
        active: true,
      });
      setStatus("Listing saved. Wholesale cost still comes from the WMS.");
      event.currentTarget.reset();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Save failed.");
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-semibold">Retail listings</h1>
        <p className="mt-2 max-w-2xl text-ink-secondary">
          Set the price shoppers see on totalhealthsupply.com. The warehouse
          still bills THS at wholesale. Other clients do this on their own sites.
        </p>
      </div>
      <form onSubmit={onSubmit} className="flex flex-wrap gap-3">
        <input name="sku" required placeholder="SKU" className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm" />
        <input name="retailPrice" type="number" min={0} step="0.01" required placeholder="Retail $" className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm" />
        <button className="h-10 rounded-md bg-primary px-4 font-display text-sm font-medium text-bg">
          Save listing
        </button>
      </form>
      {status ? <p className="font-display text-sm text-ink-secondary">{status}</p> : null}
      <table className="w-full text-left font-display text-sm">
        <thead className="border-b border-border text-muted">
          <tr>
            <th className="py-2 pr-4 font-medium">SKU</th>
            <th className="py-2 pr-4 font-medium">Title</th>
            <th className="py-2 pr-4 font-medium">Wholesale</th>
            <th className="py-2 pr-4 font-medium">Retail</th>
            <th className="py-2 font-medium">On site</th>
          </tr>
        </thead>
        <tbody>
          {(catalog ?? []).map((row) => (
            <tr key={row.sku} className="border-b border-border">
              <td className="py-3 pr-4 font-medium">{row.sku}</td>
              <td className="py-3 pr-4">{row.title}</td>
              <td className="py-3 pr-4">
                {row.wholesalePrice != null ? `$${row.wholesalePrice.toFixed(2)}` : "—"}
              </td>
              <td className="py-3 pr-4">${row.retailPrice.toFixed(2)}</td>
              <td className="py-3">${row.advertisedPrice.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
