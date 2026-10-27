"use client";

import { useQuery } from "convex/react";
import Link from "next/link";

import { api } from "@ths/backend/api";

export default function WmsHomePage() {
  const levels = useQuery(api.inventory.listLevels, {});
  const orders = useQuery(api.fulfillment.list, {});
  const clients = useQuery(api.clients.list, {});
  const purchasing = useQuery(api.procurement.list, { status: "open" });

  const lowStock = levels?.filter((row) => row.available <= 12).length;
  const openOrders = orders?.filter(
    (row) => row.status === "reserved" || row.status === "received" || row.status === "packed",
  ).length;

  return (
    <div className="space-y-10">
      <header>
        <h1 className="font-display text-3xl font-semibold tracking-tight">Overview</h1>
        <p className="mt-3 max-w-[65ch] text-ink-secondary">
          Stock on hand, orders waiting to ship, and the buys those orders still need.
        </p>
      </header>
      <section aria-labelledby="open-work-heading">
        <h2 id="open-work-heading" className="font-display text-xl font-semibold">
          Open work
        </h2>
        <ul className="mt-4 border-y border-border">
          <WorkLink
            href="/orders"
            label="Open fulfillment"
            detail="Reserved, received, or packed"
            value={countLabel(openOrders)}
          />
          <WorkLink
            href="/purchasing"
            label="Open purchasing"
            detail="Quantities QuickBooks could not cover"
            value={countLabel(purchasing?.length)}
          />
          <WorkLink
            href="/inventory"
            label="Low stock"
            detail="Available is 12 or fewer"
            value={countLabel(lowStock)}
          />
          <WorkLink
            href="/clients"
            label="Wholesale clients"
            detail="Storefronts invoiced from this warehouse"
            value={countLabel(clients?.length)}
          />
        </ul>
      </section>
    </div>
  );
}

function countLabel(value: number | undefined) {
  return value === undefined ? "…" : String(value);
}

function WorkLink({
  href,
  label,
  detail,
  value,
}: {
  href: string;
  label: string;
  detail: string;
  value: string;
}) {
  return (
    <li className="border-b border-border last:border-b-0">
      <Link
        href={href}
        className="flex items-baseline justify-between gap-6 py-4 hover:text-primary"
      >
        <span>
          <span className="block font-display text-base font-semibold">{label}</span>
          <span className="mt-1 block text-sm text-ink-secondary">{detail}</span>
        </span>
        <span className="font-display text-lg font-semibold tabular-nums">{value}</span>
      </Link>
    </li>
  );
}
