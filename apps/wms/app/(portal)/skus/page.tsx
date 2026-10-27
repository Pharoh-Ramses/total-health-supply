"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { FormEvent, useState } from "react";

import { api } from "@ths/backend/api";

type DistributionClass = "otc" | "provider_only" | "unclassified";
type SkuStatus = "active" | "draft" | "archived";

type SkuDraft = {
  sku: string;
  title: string;
  brand: string;
  distributionClass: DistributionClass;
  qbOnHand: string;
  qboItemId: string;
  status?: SkuStatus;
};

const emptyDraft: SkuDraft = {
  sku: "",
  title: "",
  brand: "",
  distributionClass: "unclassified",
  qbOnHand: "",
  qboItemId: "",
};

export default function SkusPage() {
  const skus = useQuery(api.skus.list, {});
  const upsert = useMutation(api.skus.upsert);
  const [status, setStatus] = useState<string | null>(null);
  const [draft, setDraft] = useState<SkuDraft>(emptyDraft);
  const [formInstance, setFormInstance] = useState(0);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const qbOnHandText = String(data.get("qbOnHand") ?? "").trim();
    let qbOnHand: number | undefined;
    if (qbOnHandText !== "") {
      const parsed = Number(qbOnHandText);
      if (!Number.isFinite(parsed) || parsed < 0) {
        setStatus("QuickBooks on-hand must be a number zero or greater.");
        return;
      }
      qbOnHand = parsed;
    }
    const qboItemId = String(data.get("qboItemId") ?? "").trim();
    const savedStatus = String(data.get("status") ?? "");
    try {
      await upsert({
        sku: String(data.get("sku") ?? ""),
        title: String(data.get("title") ?? ""),
        brand: String(data.get("brand") ?? "") || undefined,
        distributionClass: String(data.get("distributionClass") ?? "unclassified") as DistributionClass,
        ...(qbOnHand !== undefined ? { qbOnHand } : {}),
        ...(qboItemId ? { qboItemId } : {}),
        ...(savedStatus === "active" || savedStatus === "draft" || savedStatus === "archived"
          ? { status: savedStatus }
          : {}),
      });
      setStatus("Saved.");
      setDraft(emptyDraft);
      setFormInstance((value) => value + 1);
      form.reset();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Save failed.");
    }
  }

  function editSku(sku: {
    sku: string;
    title: string;
    brand?: string;
    distributionClass: DistributionClass;
    qbOnHand?: number;
    qboItemId?: string;
    status: SkuStatus;
  }) {
    setDraft({
      sku: sku.sku,
      title: sku.title,
      brand: sku.brand ?? "",
      distributionClass: sku.distributionClass,
      qbOnHand: sku.qbOnHand === undefined ? "" : String(sku.qbOnHand),
      qboItemId: sku.qboItemId ?? "",
      status: sku.status,
    });
    setFormInstance((value) => value + 1);
    setStatus(null);
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-semibold">SKUs</h1>
        <p className="mt-2 max-w-2xl text-ink-secondary">
          The SKU string matches QuickBooks. qbOnHand is the QuickBooks available
          quantity an order uses to decide what ships now and what is purchased.
          Warehouse identity still decides OTC vs provider-only.
        </p>
      </div>

      <form
        key={formInstance}
        onSubmit={onSubmit}
        className="grid gap-3 rounded-lg border border-border bg-surface p-5 sm:grid-cols-2 lg:grid-cols-3"
      >
        <Field name="sku" label="SKU" required defaultValue={draft.sku} />
        <Field name="title" label="Title" required defaultValue={draft.title} />
        <Field name="brand" label="Brand" defaultValue={draft.brand} />
        <label className="block font-display text-sm">
          <span className="mb-1 block text-ink-secondary">Class</span>
          <select
            name="distributionClass"
            className="h-10 w-full rounded-md border border-border bg-bg px-3"
            defaultValue={draft.distributionClass}
          >
            <option value="unclassified">Unclassified</option>
            <option value="otc">OTC</option>
            <option value="provider_only">Provider-only</option>
          </select>
        </label>
        <Field
          name="qbOnHand"
          label="QuickBooks on-hand"
          defaultValue={draft.qbOnHand}
          type="number"
          min={0}
          step="any"
          help="Leave blank on an existing SKU to keep the saved quantity. A new SKU left blank starts at zero."
        />
        <Field
          name="qboItemId"
          label="QuickBooks item id"
          defaultValue={draft.qboItemId}
          help="Used for the item link on an order. Leave blank to keep the saved id."
        />
        {draft.status ? <input type="hidden" name="status" value={draft.status} /> : null}
        <div className="flex items-end">
          <button className="h-10 rounded-md bg-primary px-4 font-display text-sm font-medium text-bg hover:bg-primary-hover">
            Save SKU
          </button>
        </div>
        {status ? (
          <p className="font-display text-sm text-ink-secondary sm:col-span-2 lg:col-span-3">
            {status}
          </p>
        ) : null}
      </form>

      {skus === undefined ? (
        <p className="font-display text-sm text-ink-secondary">Loading…</p>
      ) : skus.length === 0 ? (
        <p className="font-display text-sm text-ink-secondary">
          No SKUs yet. Save one above, or{" "}
          <Link href="/upload" className="text-primary underline-offset-2 hover:underline">
            upload a catalog file
          </Link>
          .
        </p>
      ) : (
      <div className="overflow-x-auto">
        <table className="w-full text-left font-display text-sm tabular-nums">
          <thead className="border-b border-border text-muted">
            <tr>
              <th className="py-2 pr-4 font-medium">SKU</th>
              <th className="py-2 pr-4 font-medium">Title</th>
              <th className="py-2 pr-4 font-medium">Class</th>
              <th className="py-2 pr-4 font-medium">QB on-hand</th>
              <th className="py-2 pr-4 font-medium">QB item</th>
              <th className="py-2 pr-4 font-medium">Status</th>
              <th className="py-2 font-medium">Edit</th>
            </tr>
          </thead>
          <tbody>
            {(skus ?? []).map((sku) => (
              <tr key={sku._id} className="border-b border-border">
                <td className="py-3 pr-4 font-medium">{sku.sku}</td>
                <td className="py-3 pr-4">{sku.title}</td>
                <td className="py-3 pr-4">{sku.distributionClass.replace("_", " ")}</td>
                <td className="py-3 pr-4">{sku.qbOnHand ?? "—"}</td>
                <td className="py-3 pr-4">{sku.qboItemId ?? "—"}</td>
                <td className="py-3 pr-4">{sku.status}</td>
                <td className="py-3">
                  <button
                    type="button"
                    className="rounded-md border border-border px-3 py-1.5"
                    onClick={() => editSku(sku)}
                  >
                    Edit
                  </button>
                </td>
              </tr>
            ))}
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
  step,
  help,
}: {
  name: string;
  label: string;
  required?: boolean;
  defaultValue?: string;
  type?: string;
  min?: number;
  step?: string;
  help?: string;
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
        className="h-10 w-full rounded-md border border-border bg-bg px-3"
      />
      {help ? <span className="mt-1 block text-xs text-muted">{help}</span> : null}
    </label>
  );
}
