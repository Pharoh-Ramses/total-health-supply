"use client";

import { useQuery } from "convex/react";

import { api } from "@ths/backend/api";
import { SeedDemoButton } from "@/components/seed-demo-button";

export default function WmsHomePage() {
  const stats = useQuery(api.storefronts.stats, { storefrontSlug: "ths" });
  const levels = useQuery(api.inventory.listLevels, {});
  const orders = useQuery(api.fulfillment.list, {});
  const clients = useQuery(api.clients.list, {});

  const lowStock = (levels ?? []).filter((row) => row.available <= 12).length;
  const openOrders = (orders ?? []).filter(
    (row) => row.status === "reserved" || row.status === "received" || row.status === "packed",
  ).length;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight">Warehouse</h1>
        <p className="mt-2 max-w-2xl text-ink-secondary">
          SKUs and on-hand stock live here. Storefronts (including THS) set their own
          retail prices and payment. We sell to them at wholesale and fulfill the box.
        </p>
      </div>
      <SeedDemoButton />
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="SKUs" value={stats?.listingCount ?? "—"} />
        <Stat label="Low stock" value={levels ? lowStock : "—"} />
        <Stat label="Open fulfillment" value={orders ? openOrders : "—"} />
        <Stat label="Wholesale clients" value={clients?.length ?? "—"} />
      </ul>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <li className="rounded-lg border border-border bg-surface p-5">
      <p className="font-display text-xs font-medium uppercase tracking-wide text-muted">
        {label}
      </p>
      <p className="mt-2 font-display text-3xl font-semibold">{value}</p>
    </li>
  );
}
