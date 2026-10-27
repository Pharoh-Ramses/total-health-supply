"use client";

import { useQuery } from "convex/react";

import { api } from "@ths/backend/api";

export default function ChannelsPage() {
  const policies = useQuery(api.channels.eligibleSkus, {});

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold">Channels</h1>
        <p className="mt-2 max-w-2xl text-ink-secondary">
          Eligibility lives next to the SKU (OTC vs provider-only). Marketplace
          adapters are still unassigned — this table does not call Amazon, eBay,
          or Walmart.
        </p>
      </div>
      {policies === undefined ? (
        <p className="font-display text-sm text-ink-secondary">Loading…</p>
      ) : policies.length === 0 ? (
        <p className="font-display text-sm text-ink-secondary">No channel policies yet.</p>
      ) : (
      <ul className="grid gap-4 lg:grid-cols-2">
        {policies.map((policy) => (
          <li key={policy._id} className="rounded-lg border border-border p-5">
            <p className="font-display text-lg font-semibold">{policy.name}</p>
            <p className="mt-1 font-display text-sm text-muted">
              {policy.kind.replaceAll("_", " ")} · adapter {policy.adapterOwner}
            </p>
            <p className="mt-3 text-sm text-ink-secondary">{policy.notes}</p>
            <p className="mt-4 font-display text-sm">
              Eligible SKUs: {policy.eligibleSkus.join(", ") || "none yet"}
            </p>
          </li>
        ))}
      </ul>
      )}
    </div>
  );
}
