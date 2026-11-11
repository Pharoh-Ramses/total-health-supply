"use client";

import { usePaginatedQuery, useQuery } from "convex/react";
import Link from "next/link";
import { useRef, useState } from "react";

import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";

import { Pager, usePagedQuery } from "@/components/paging";
import {
  Empty,
  Field,
  NoticeLine,
  PageHeader,
  Section,
  inputClass,
  linkClass,
  money,
  secondaryButton,
  when,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";

type Counted = Extract<
  NonNullable<ReturnType<typeof useTotals>>["totals"],
  { kind: "counted" }
>["counts"];

function useTotals() {
  return useQuery(api.overview.totals, {});
}

const QUEUES: Array<{
  label: string;
  detail: string;
  href: string;
  count: (c: Counted) => number;
}> = [
  {
    label: "Exceptions",
    detail: "Orders that need a person",
    href: "/orders?queue=exception",
    count: (c) => c.order.exception,
  },
  {
    label: "Ready to send",
    detail: "Paid, reserved, weighed; going to ShipStation",
    href: "/orders?queue=ready_to_send",
    count: (c) => c.order.ready_to_send,
  },
  {
    label: "Awaiting stock",
    detail: "Paid, some units still to arrive",
    href: "/orders?queue=awaiting_stock",
    count: (c) => c.order.awaiting_stock,
  },
  {
    label: "To purchase",
    detail: "Open buys for paid orders",
    href: "/receiving/purchasing?status=open",
    count: (c) => c.task.open,
  },
  {
    label: "Awaiting payment",
    detail: "Units held, nothing bought or sent",
    href: "/orders?queue=awaiting_payment",
    count: (c) => c.order.awaiting_payment,
  },
  {
    label: "In ShipStation",
    detail: "Sent; no label yet",
    href: "/orders?queue=in_shipstation",
    count: (c) => c.order.in_shipstation,
  },
  {
    label: "Label created",
    detail: "Labelled; mark dispatched when it leaves",
    href: "/orders?queue=label_created",
    count: (c) => c.order.label_created,
  },
  {
    label: "QuickBooks blocked",
    detail: "Waiting on setup or an item link",
    href: "/settings/quickbooks-posting?state=blocked",
    count: (c) => c.qbo.blocked,
  },
  {
    label: "QuickBooks review",
    detail: "No clear answer; check QuickBooks",
    href: "/settings/quickbooks-posting?state=review",
    count: (c) => c.qbo.review,
  },
  {
    label: "QuickBooks rejected",
    detail: "QuickBooks refused the change",
    href: "/settings/quickbooks-posting?state=rejected",
    count: (c) => c.qbo.rejected,
  },
  {
    label: "Low stock",
    detail: "Free is at or under the product's level",
    href: "/inventory?view=low",
    count: (c) => c.stock.low,
  },
];

export default function OverviewPage() {
  const read = useTotals();
  const counts = read?.totals.kind === "counted" ? read.totals.counts : null;

  return (
    <div className="space-y-10">
      <PageHeader title="Overview">
        Exact counts of the work waiting, each linked to its list.
      </PageHeader>

      {read?.totals.kind === "uninitialized" ? (
        <p className="max-w-[65ch] rounded-md border border-border bg-surface p-4 text-sm text-ink-secondary">
          Totals are not counted yet. They start once the one-time count
          backfill has run on this deployment. The lists behind each link still
          work.
        </p>
      ) : null}

      <ul className="grid gap-x-8 border-y border-border sm:grid-cols-2">
        {QUEUES.map((queue) => (
          <li
            key={queue.label}
            className="border-b border-border last:border-b-0 sm:[&:nth-last-child(2)]:border-b-0"
          >
            <Link
              href={queue.href}
              className="flex items-baseline justify-between gap-6 py-4 hover:text-primary"
            >
              <span>
                <span className="block font-display text-base font-semibold">
                  {queue.label}
                </span>
                <span className="mt-1 block text-sm text-ink-secondary">
                  {queue.detail}
                </span>
              </span>
              <span className="font-display text-lg font-semibold tabular-nums">
                {read === undefined ? "…" : counts ? queue.count(counts) : "—"}
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <HeldCheckouts held={counts?.checkout.held ?? null} />
      <OrderExceptions />

      <Section title="Setup">
        {read === undefined ? (
          <Empty>Loading…</Empty>
        ) : (
          <ul className="space-y-2 text-sm">
            <SetupLine
              ok={read.setup.wmsCommands}
              label="Staff writes"
              detail="Staff write service"
            />
            <SetupLine
              ok={read.setup.storefrontCommands}
              label="Website checkout writes"
              detail="Website order handoff"
            />
            <SetupLine
              ok={read.setup.shipstation}
              label="ShipStation sending"
              detail="Warehouse and shipping connection"
            />
            <SetupLine
              ok={read.setup.qboPosting.kind === "configured"}
              label="QuickBooks quantity posting"
              detail={
                read.setup.qboPosting.kind === "configured"
                  ? `Policy set (${read.setup.qboPosting.environment})`
                  : "No posting policy; changes wait as blocked"
              }
            />
          </ul>
        )}
        <p className="text-sm">
          <Link href="/settings" className={linkClass}>
            Settings
          </Link>{" "}
          ·{" "}
          <Link href="/intake" className={linkClass}>
            Website requests
          </Link>
        </p>
      </Section>
    </div>
  );
}

function SetupLine({
  ok,
  label,
  detail,
}: {
  ok: boolean;
  label: string;
  detail: string;
}) {
  return (
    <li className="flex flex-wrap items-baseline gap-x-3">
      <span className="font-display font-medium">{label}</span>
      <span className={ok ? "text-ink-secondary" : "font-medium text-ink"}>
        {ok ? "Set up" : "Not set up"}
      </span>
      <span className="text-muted">{detail}</span>
    </li>
  );
}

function HeldCheckouts({ held }: { held: number | null }) {
  const checkouts = usePagedQuery(
    api.fulfillment.heldCheckoutsPage,
    {},
    { size: 10, key: "held" },
  );
  const top = useRef<HTMLUListElement>(null);
  const command = useCommand();
  const [dismissing, setDismissing] = useState<Id<"storefrontOrders"> | null>(
    null,
  );
  const [note, setNote] = useState("");

  return (
    <Section title={`Paid checkouts held${held === null ? "" : ` (${held})`}`}>
      <p className="max-w-[65ch] text-sm text-ink-secondary">
        The shopper paid and the website order is saved, but the warehouse order
        could not be made. Fix the cause (publish the product, add its wholesale
        price), then retry.
      </p>
      <NoticeLine notice={command.notice} />
      {checkouts.rows === undefined ? (
        <Empty>Loading…</Empty>
      ) : checkouts.rows.length === 0 ? (
        <Empty>
          {checkouts.number === 1
            ? "No held checkouts."
            : "No more held checkouts."}
        </Empty>
      ) : (
        <ul
          ref={top}
          aria-busy={checkouts.status === "loading"}
          className={`divide-y divide-border border-y border-border transition-opacity duration-150 ${checkouts.status === "loading" ? "opacity-60" : ""}`}
        >
          {checkouts.rows.map((row) => (
            <li key={row._id} className="space-y-2 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <span className="font-display font-semibold">
                  {row.orderNumber} · {money(row.total)} · {row.email}
                </span>
                <span className="text-xs text-muted">
                  {when(row.createdAt)}
                </span>
              </div>
              <p className="text-sm text-ink-secondary">
                {row.hold?.detail || row.hold?.reason} ·{" "}
                {row.lines
                  .map((line) => `${line.sku} ×${line.quantity}`)
                  .join(", ")}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={secondaryButton}
                  disabled={command.busy}
                  onClick={() =>
                    command.run(
                      "checkout.retry",
                      { storefrontOrderId: row._id },
                      (result) =>
                        result.fulfillment.kind === "accepted"
                          ? `${row.orderNumber} is now a warehouse order.`
                          : `Still held: ${result.fulfillment.reason}.`,
                    )
                  }
                >
                  Retry
                </button>
                {dismissing === row._id ? (
                  <form
                    className="flex flex-wrap items-end gap-2"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      const done = await command.run(
                        "checkout.dismiss",
                        { storefrontOrderId: row._id, note },
                        () => "Dismissed.",
                      );
                      if (done.ok) {
                        setDismissing(null);
                        setNote("");
                      }
                    }}
                  >
                    <Field label="Why (handled elsewhere)">
                      <input
                        className={inputClass}
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        required
                      />
                    </Field>
                    <button className={secondaryButton} disabled={command.busy}>
                      Dismiss
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    className={secondaryButton}
                    onClick={() => setDismissing(row._id)}
                  >
                    Dismiss…
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pager list={checkouts} noun={["checkout", "checkouts"]} top={top} />
    </Section>
  );
}

function OrderExceptions() {
  const { results, status } = usePaginatedQuery(
    api.fulfillment.ordersPage,
    { queue: "exception" },
    { initialNumItems: 8 },
  );
  return (
    <Section
      title="Order exceptions"
      actions={
        <Link href="/orders?queue=exception" className={`${linkClass} text-sm`}>
          All exceptions
        </Link>
      }
    >
      {status === "LoadingFirstPage" ? (
        <Empty>Loading…</Empty>
      ) : results.length === 0 ? (
        <Empty>No order exceptions.</Empty>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {results.map((row) => (
            <li key={row._id}>
              <Link
                href={`/orders/${row._id}`}
                className="flex flex-wrap items-baseline justify-between gap-3 py-3 hover:text-primary"
              >
                <span className="font-display font-semibold">
                  {row.externalOrderId}
                </span>
                <span className="text-sm text-ink-secondary">
                  {row.exception?.message ?? "Needs a person"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
