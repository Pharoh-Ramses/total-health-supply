"use client";

import { useMutation, useQuery } from "convex/react";
import { FormEvent, useState } from "react";

import { api } from "@ths/backend/api";

export default function SkusPage() {
  const skus = useQuery(api.skus.list, {});
  const upsert = useMutation(api.skus.upsert);
  const [status, setStatus] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await upsert({
        sku: String(form.get("sku") ?? ""),
        title: String(form.get("title") ?? ""),
        brand: String(form.get("brand") ?? "") || undefined,
        distributionClass: String(form.get("distributionClass") ?? "unclassified") as
          | "otc"
          | "provider_only"
          | "unclassified",
      });
      setStatus("Saved.");
      event.currentTarget.reset();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Save failed.");
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-semibold">SKUs</h1>
        <p className="mt-2 text-ink-secondary">
          Warehouse identity. OTC vs provider-only is decided here, not on each storefront.
        </p>
      </div>

      <form
        onSubmit={onSubmit}
        className="grid gap-3 rounded-lg border border-border bg-surface p-5 sm:grid-cols-2 lg:grid-cols-5"
      >
        <Field name="sku" label="SKU" required />
        <Field name="title" label="Title" required />
        <Field name="brand" label="Brand" />
        <label className="block font-display text-sm">
          <span className="mb-1 block text-ink-secondary">Class</span>
          <select
            name="distributionClass"
            className="h-10 w-full rounded-md border border-border bg-bg px-3"
            defaultValue="unclassified"
          >
            <option value="unclassified">Unclassified</option>
            <option value="otc">OTC</option>
            <option value="provider_only">Provider-only</option>
          </select>
        </label>
        <div className="flex items-end">
          <button className="h-10 rounded-md bg-primary px-4 font-display text-sm font-medium text-bg">
            Save SKU
          </button>
        </div>
        {status ? (
          <p className="font-display text-sm text-ink-secondary sm:col-span-2 lg:col-span-5">
            {status}
          </p>
        ) : null}
      </form>

      <div className="overflow-x-auto">
        <table className="w-full text-left font-display text-sm">
          <thead className="border-b border-border text-muted">
            <tr>
              <th className="py-2 pr-4 font-medium">SKU</th>
              <th className="py-2 pr-4 font-medium">Title</th>
              <th className="py-2 pr-4 font-medium">Class</th>
              <th className="py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {(skus ?? []).map((sku) => (
              <tr key={sku._id} className="border-b border-border">
                <td className="py-3 pr-4 font-medium">{sku.sku}</td>
                <td className="py-3 pr-4">{sku.title}</td>
                <td className="py-3 pr-4">{sku.distributionClass.replace("_", " ")}</td>
                <td className="py-3">{sku.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Field({
  name,
  label,
  required,
}: {
  name: string;
  label: string;
  required?: boolean;
}) {
  return (
    <label className="block font-display text-sm">
      <span className="mb-1 block text-ink-secondary">{label}</span>
      <input
        name={name}
        required={required}
        className="h-10 w-full rounded-md border border-border bg-bg px-3"
      />
    </label>
  );
}
