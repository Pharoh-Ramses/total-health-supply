"use client";

import { useQuery } from "convex/react";

import { api } from "@ths/backend/api";

export default function ManageHomePage() {
  const stats = useQuery(api.storefronts.stats, {
    storefrontSlug: "ths",
  });
  const promotions = useQuery(api.promotions.listForStorefront, {
    storefrontSlug: "ths",
  });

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
      <ul className="grid gap-4 sm:grid-cols-2">
        <li className="rounded-lg border border-border bg-surface p-5">
          <p className="font-display text-xs uppercase tracking-wide text-muted">Listings</p>
          <p className="mt-2 font-display text-3xl font-semibold">
            {stats?.listingCount ?? "—"}
          </p>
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
