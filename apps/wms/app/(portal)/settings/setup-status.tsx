"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";

import { api } from "@ths/backend/api";

import { Badge, Empty, Section, linkClass } from "@/components/ui";

export type OverviewSetup = FunctionReturnType<
  typeof api.overview.totals
>["setup"];

export type SetupCheck = {
  ok: boolean;
  label: string;
  /** What works and what does not, in the current state. */
  detail: string;
  /** Where staff fix it when it is not set up. */
  fix: { href: string; text: string };
};

const SETTINGS = { href: "/settings", text: "Open Settings" };

const PUSHED_CHANGES = [
  ["receipt", "supplier receipts"],
  ["manual", "count and receipt corrections"],
  ["dispatch", "dispatched orders"],
] as const;

function quickBooksCheck(setup: OverviewSetup): SetupCheck {
  const fix = { href: "/settings/quickbooks-posting", text: "Set up pushing" };
  if (setup.qboPosting.kind === "configured") {
    const policy = setup.qboPosting;
    const pushed = PUSHED_CHANGES.filter(([key]) => policy[key] === "post").map(
      ([, label]) => label,
    );
    return {
      ok: true,
      label: "Pushing to QuickBooks",
      detail:
        pushed.length === 0
          ? "Set to push nothing; QuickBooks quantities are kept up elsewhere."
          : `Pushes ${pushed.join(", ")} to QuickBooks (${policy.environment}).`,
      fix,
    };
  }
  if (!setup.qboConnected) {
    return {
      ok: false,
      label: "QuickBooks connection",
      detail: "We can't read from QuickBooks or push stock changes to it.",
      fix: { href: "/quickbooks", text: "Connect QuickBooks" },
    };
  }
  return {
    ok: false,
    label: "Pushing to QuickBooks",
    detail:
      "We can read from QuickBooks, but can't push warehouse stock changes to it yet. Until then, stock changes wait here unsent.",
    fix,
  };
}

export function setupChecks(setup: OverviewSetup): SetupCheck[] {
  return [
    {
      ok: setup.wmsCommands,
      label: "Staff writes",
      detail: setup.wmsCommands
        ? "Staff changes in the WMS save."
        : "Staff can view the WMS, but changes won't save.",
      fix: SETTINGS,
    },
    {
      ok: setup.storefrontCommands,
      label: "Website checkout writes",
      detail: setup.storefrontCommands
        ? "Paid shop orders reach the warehouse."
        : "Paid shop orders can't reach the warehouse.",
      fix: SETTINGS,
    },
    {
      ok: setup.shipstation,
      label: "ShipStation sending",
      detail: setup.shipstation
        ? "Ready orders go to ShipStation for labels."
        : "Orders can't go to ShipStation for labels.",
      fix: SETTINGS,
    },
    quickBooksCheck(setup),
  ];
}

export function missingSetup(setup: OverviewSetup): SetupCheck[] {
  return setupChecks(setup).filter((item) => !item.ok);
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
                <p className="text-xs text-muted">
                  {item.detail}
                  {!item.ok && item.fix !== SETTINGS ? (
                    <>
                      {" "}
                      <Link href={item.fix.href} className={linkClass}>
                        {item.fix.text}
                      </Link>
                    </>
                  ) : null}
                </p>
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
