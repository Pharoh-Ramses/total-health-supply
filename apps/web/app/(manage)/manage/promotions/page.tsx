"use client";

import { useMutation, useQuery } from "convex/react";
import { FormEvent, useState } from "react";

import { api } from "@ths/backend/api";

export default function PromotionsPage() {
  const promotions = useQuery(api.promotions.listForStorefront, {
    storefrontSlug: "ths",
  });
  const upsert = useMutation(api.promotions.upsert);
  const setEnabled = useMutation(api.promotions.setEnabled);
  const [status, setStatus] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await upsert({
        storefrontSlug: "ths",
        name: String(form.get("name") ?? ""),
        headline: String(form.get("headline") ?? ""),
        description: String(form.get("description") ?? "") || undefined,
        type: String(form.get("type") ?? "percent_off") as
          | "percent_off"
          | "amount_off"
          | "sale_price",
        percentOff: Number(form.get("percentOff") || 0) || undefined,
        amountOff: Number(form.get("amountOff") || 0) || undefined,
        sku: String(form.get("sku") ?? "") || undefined,
        startsAt: Date.now(),
        enabled: true,
      });
      setStatus("Promotion saved.");
      event.currentTarget.reset();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Save failed.");
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-semibold">Promotions</h1>
        <p className="mt-2 max-w-2xl text-ink-secondary">
          Sales are a storefront concern. The WMS does not change wholesale when
          you run 10% off gloves on the THS site.
        </p>
      </div>
      <form onSubmit={onSubmit} className="grid gap-3 rounded-lg border border-border bg-surface p-5 sm:grid-cols-2">
        <input name="name" required placeholder="Internal name" className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm" />
        <input name="headline" required placeholder="Headline" className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm" />
        <select name="type" className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm">
          <option value="percent_off">Percent off</option>
          <option value="amount_off">Amount off</option>
          <option value="sale_price">Sale price</option>
        </select>
        <input name="percentOff" type="number" min={0} max={100} placeholder="% off" className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm" />
        <input name="amountOff" type="number" min={0} step="0.01" placeholder="$ off or sale price" className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm" />
        <input name="sku" placeholder="SKU (optional)" className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm" />
        <textarea name="description" placeholder="Description" className="min-h-24 rounded-md border border-border bg-bg px-3 py-2 font-display text-sm sm:col-span-2" />
        <button className="h-10 w-fit rounded-md bg-primary px-4 font-display text-sm font-medium text-bg">
          Create promotion
        </button>
      </form>
      {status ? <p className="font-display text-sm text-ink-secondary">{status}</p> : null}
      <ul className="space-y-3">
        {(promotions ?? []).map((promo) => (
          <li key={promo._id} className="flex items-start justify-between gap-4 rounded-lg border border-border p-4">
            <div>
              <p className="font-display font-semibold">{promo.headline}</p>
              <p className="mt-1 font-display text-sm text-muted">
                {promo.name}
                {promo.skuCode ? ` · ${promo.skuCode}` : " · whole storefront"}
              </p>
            </div>
            <button
              type="button"
              className="rounded-md border border-border px-3 py-1.5 font-display text-sm"
              onClick={() => setEnabled({ promotionId: promo._id, enabled: !promo.enabled })}
            >
              {promo.enabled ? "Disable" : "Enable"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
