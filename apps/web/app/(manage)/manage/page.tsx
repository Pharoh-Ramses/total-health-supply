"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { api } from "@ths/backend/api";

export default function ManageHomePage() {
  const seed = useMutation(api.seed.demo);
  const [now] = useState(() => Date.now());
  const catalog = useQuery(api.storefronts.catalog, {
    storefrontSlug: "ths",
    now,
  });
  const promotions = useQuery(api.promotions.listForStorefront, {
    storefrontSlug: "ths",
  });
  const [status, setStatus] = useState<string | null>(null);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-semibold">THS merchandising</h1>
        <p className="mt-2 max-w-2xl text-ink-secondary">
          This app owns the THS website: retail prices, promotions, and Square
          checkout. The WMS owns SKUs and wholesale cost. Other clinics will
          run their own storefronts the same way.
        </p>
      </div>
      <button
        type="button"
        className="h-10 rounded-md bg-primary px-4 font-display text-sm font-medium text-bg"
        onClick={async () => {
          setStatus("Seeding…");
          try {
            await seed({});
            setStatus("Demo catalog loaded for the THS storefront.");
          } catch (error) {
            setStatus(error instanceof Error ? error.message : "Seed failed.");
          }
        }}
      >
        Load demo catalog
      </button>
      {status ? <p className="font-display text-sm text-ink-secondary">{status}</p> : null}
      <ul className="grid gap-4 sm:grid-cols-2">
        <li className="rounded-lg border border-border bg-surface p-5">
          <p className="font-display text-xs uppercase tracking-wide text-muted">Listings</p>
          <p className="mt-2 font-display text-3xl font-semibold">{catalog?.length ?? "—"}</p>
        </li>
        <li className="rounded-lg border border-border bg-surface p-5">
          <p className="font-display text-xs uppercase tracking-wide text-muted">Promotions</p>
          <p className="mt-2 font-display text-3xl font-semibold">
            {promotions?.filter((row) => row.enabled).length ?? "—"}
          </p>
        </li>
      </ul>
    </div>
  );
}
