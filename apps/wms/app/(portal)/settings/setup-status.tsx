"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";

import { api } from "@ths/backend/api";

import { Badge, Empty, Section } from "@/components/ui";

export type OverviewSetup = FunctionReturnType<
  typeof api.overview.totals
>["setup"];

export type SetupCheck = {
  ok: boolean;
  label: string;
  detail: string;
};

export function setupChecks(setup: OverviewSetup): SetupCheck[] {
  return [
    {
      ok: setup.wmsCommands,
      label: "Staff writes",
      detail: "Staff write service",
    },
    {
      ok: setup.storefrontCommands,
      label: "Website checkout writes",
      detail: "Website order handoff",
    },
    {
      ok: setup.shipstation,
      label: "ShipStation sending",
      detail: "Warehouse and shipping connection",
    },
    {
      ok: setup.qboPosting.kind === "configured",
      label: "QuickBooks quantity posting",
      detail:
        setup.qboPosting.kind === "configured"
          ? `Policy set (${setup.qboPosting.environment})`
          : "No posting policy; changes wait as blocked",
    },
  ];
}

export function missingSetupLabels(setup: OverviewSetup): string[] {
  return setupChecks(setup)
    .filter((item) => !item.ok)
    .map((item) => item.label);
}

export function SetupStatus() {
  const read = useQuery(api.overview.totals, {});
  const checks = read ? setupChecks(read.setup) : null;

  return (
    <Section title="System setup">
      {checks === null ? (
        <Empty>Loading setup status…</Empty>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-bg font-display text-sm">
          {checks.map((item) => (
            <li
              key={item.label}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="font-medium text-ink">{item.label}</p>
                <p className="text-xs text-muted">{item.detail}</p>
              </div>
              <Badge tone={item.ok ? "positive" : "caution"}>
                {item.ok ? "Set up" : "Not set up"}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
