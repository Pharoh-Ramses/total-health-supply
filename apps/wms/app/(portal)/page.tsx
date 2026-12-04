"use client";

import { usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useRef, useState } from "react";

import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";

import { waitingAge } from "@/components/membership-dialogs";
import { Pager, usePagedQuery } from "@/components/paging";
import {
  Badge,
  Empty,
  Field,
  NoticeLine,
  PageHeader,
  Section,
  inputClass,
  linkClass,
  money,
  primaryButton,
  secondaryButton,
  when,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import { clientsHref } from "@/lib/client-list";
import {
  RX_FILTERS,
  RX_WORKLIST_IDS,
  licensesToReview,
  rxRequestHref,
} from "@/lib/rx-approval";

import { missingSetup } from "./settings/setup-status";

type TotalsRead = FunctionReturnType<typeof api.overview.totals>;
type Counted = Extract<TotalsRead["totals"], { kind: "counted" }>["counts"];
type ReviewItem = FunctionReturnType<typeof api.clients.reviewQueue>[number];
type RxCounts = FunctionReturnType<typeof api.overview.rxCounts>;

type AttentionTone = "info" | "critical" | "caution";

const ACTIVE_CARD_STYLES: Record<
  AttentionTone,
  { card: string; count: string }
> = {
  info: {
    card: "border-primary/40 bg-primary-subtle/50 hover:border-primary",
    count: "text-primary",
  },
  critical: {
    card: "border-danger/40 bg-danger-subtle/50 hover:border-danger",
    count: "text-danger",
  },
  caution: {
    card: "border-warning-ink/35 bg-warning-bg/60 hover:border-warning-ink/60",
    count: "text-warning-ink",
  },
};

const PIPELINE: Array<{
  label: string;
  href: string;
  count: (c: Counted) => number;
}> = [
  {
    label: "Awaiting payment",
    href: "/orders?queue=awaiting_payment",
    count: (c) => c.order.awaiting_payment,
  },
  {
    label: "Awaiting stock",
    href: "/orders?queue=awaiting_stock",
    count: (c) => c.order.awaiting_stock,
  },
  {
    label: "To purchase",
    href: "/receiving/purchasing?status=open",
    count: (c) => c.task.open,
  },
  {
    label: "Ready to send",
    href: "/orders?queue=ready_to_send",
    count: (c) => c.order.ready_to_send,
  },
  {
    label: "In ShipStation",
    href: "/orders?queue=in_shipstation",
    count: (c) => c.order.in_shipstation,
  },
  {
    label: "Label created",
    href: "/orders?queue=label_created",
    count: (c) => c.order.label_created,
  },
];

function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

function requestsSubtitle(read: TotalsRead | undefined): string {
  if (!read) return "Loading…";
  const { membership, pricing, joinRequest, rxRequest } = read.requests;
  const parts = [
    membership > 0 ? plural(membership, "membership", "memberships") : null,
    pricing > 0 ? `${pricing.toLocaleString()} pricing` : null,
    joinRequest > 0 ? plural(joinRequest, "team join", "team joins") : null,
    rxRequest > 0
      ? plural(rxRequest, "member Rx request", "member Rx requests")
      : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "Nothing waiting";
}

function intakeSubtitle(read: TotalsRead | undefined): string {
  if (!read) return "Loading…";
  return read.intake.new > 0
    ? `${plural(read.intake.new, "new submission", "new submissions")} waiting`
    : "Nothing waiting";
}

function exceptionsSubtitle(
  read: TotalsRead | undefined,
  counts: Counted | null,
): string {
  if (!read) return "Loading…";
  if (!counts) return "Totals not counted yet";
  const { exception } = counts.order;
  const { held } = counts.checkout;
  if (exception === 0 && held === 0) return "Nothing waiting";
  const parts = [
    exception > 0 ? plural(exception, "order", "orders") : null,
    held > 0 ? plural(held, "held checkout", "held checkouts") : null,
  ].filter(Boolean);
  return parts.join(" · ");
}

function qboSubtitle(
  read: TotalsRead | undefined,
  counts: Counted | null,
): string {
  if (!read) return "Loading…";
  if (!counts) return "Totals not counted yet";
  const { blocked, review, rejected } = counts.qbo;
  const parts = [
    blocked > 0 ? `${blocked.toLocaleString()} blocked` : null,
    review > 0 ? `${review.toLocaleString()} review` : null,
    rejected > 0 ? `${rejected.toLocaleString()} rejected` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "Nothing waiting";
}

export default function OverviewPage() {
  const read = useQuery(api.overview.totals, {});
  const queue = useQuery(api.clients.reviewQueue, {});
  const rxCounts = useQuery(api.overview.rxCounts, {});
  const counts = read?.totals.kind === "counted" ? read.totals.counts : null;
  const setupGaps = read ? missingSetup(read.setup) : [];

  const requestsTotal = read?.requests.total ?? 0;
  const intakeNew = read?.intake.new ?? 0;
  const ordersAttention = counts
    ? counts.order.exception + counts.checkout.held
    : null;
  const qboIssues = counts
    ? counts.qbo.blocked + counts.qbo.review + counts.qbo.rejected
    : null;
  const lowStock = counts ? counts.stock.low : null;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Overview"
        actions={
          <>
            <Link
              href="/requests"
              className={requestsTotal > 0 ? primaryButton : secondaryButton}
            >
              Review requests
            </Link>
            <Link href="/orders/new" className={secondaryButton}>
              Manual order
            </Link>
            <Link href="/receiving" className={secondaryButton}>
              Receive stock
            </Link>
          </>
        }
      >
        Actionable approvals, exceptions, and fulfillment flow.
      </PageHeader>

      {setupGaps.length > 0 ? (
        <ul
          role="status"
          className="space-y-2 rounded-lg border border-warning-ink/25 bg-warning-bg px-4 py-3 font-display text-sm text-warning-ink"
        >
          {setupGaps.map((gap) => (
            <li
              key={gap.label}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"
            >
              <p className="min-w-0">
                <span className="font-semibold">{gap.label} not set up.</span>{" "}
                {gap.detail}
              </p>
              <Link
                href={gap.fix.href}
                className="shrink-0 font-medium underline underline-offset-2"
              >
                {gap.fix.text}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {read?.totals.kind === "uninitialized" ? (
        <p className="max-w-[65ch] rounded-md border border-border bg-surface p-4 text-sm text-ink-secondary">
          Totals are not counted yet. They start once the one-time count
          backfill has run on this deployment. The lists behind each link still
          work.
        </p>
      ) : null}

      <Section title="Needs attention">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <AttentionCard
            label="Approvals & pricing"
            href="/requests"
            count={read === undefined ? "…" : read.requests.total}
            active={requestsTotal > 0}
            tone="info"
            subtitle={requestsSubtitle(read)}
          />
          <RxLicensesCard counts={rxCounts} queue={queue} />
          <AttentionCard
            label="Form submissions"
            href="/intake?view=new"
            count={read === undefined ? "…" : read.intake.new}
            active={intakeNew > 0}
            tone="info"
            subtitle={intakeSubtitle(read)}
          />
          <AttentionCard
            label="Order exceptions"
            href="/orders?queue=exception"
            count={
              read === undefined
                ? "…"
                : ordersAttention !== null
                  ? ordersAttention
                  : "—"
            }
            active={(ordersAttention ?? 0) > 0}
            tone="critical"
            subtitle={exceptionsSubtitle(read, counts)}
          />
          <AttentionCard
            label="QuickBooks issues"
            href="/settings/quickbooks-posting?state=blocked"
            count={
              read === undefined ? "…" : qboIssues !== null ? qboIssues : "—"
            }
            active={(qboIssues ?? 0) > 0}
            tone="critical"
            subtitle={qboSubtitle(read, counts)}
          />
          <AttentionCard
            label="Low stock"
            href="/inventory?view=low"
            count={
              read === undefined ? "…" : lowStock !== null ? lowStock : "—"
            }
            active={(lowStock ?? 0) > 0}
            tone="caution"
            subtitle={
              read === undefined
                ? "Loading…"
                : lowStock === null
                  ? "Totals not counted yet"
                  : lowStock > 0
                    ? "At or under reorder level"
                    : "Nothing low"
            }
          />
        </div>
      </Section>

      <Section title="Fulfillment pipeline">
        <ol className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
          {PIPELINE.map((stage) => {
            const value = counts ? stage.count(counts) : null;
            return (
              <li key={stage.label}>
                <Link
                  href={stage.href}
                  className="flex h-full flex-col justify-between rounded-lg border border-border bg-surface px-4 py-3 font-display transition-colors hover:border-border-strong hover:bg-surface-raised"
                >
                  <span className="text-xs font-medium text-ink-secondary">
                    {stage.label}
                  </span>
                  <span
                    className={`mt-2 text-2xl font-semibold tabular-nums ${
                      value && value > 0 ? "text-ink" : "text-muted"
                    }`}
                  >
                    {read === undefined
                      ? "…"
                      : value !== null
                        ? value.toLocaleString()
                        : "—"}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </Section>

      {queue && queue.length > 0 ? <PendingRequests queue={queue} /> : null}
      <HeldCheckouts held={counts?.checkout.held ?? null} />
      <OrderExceptions count={counts?.order.exception ?? null} />
    </div>
  );
}

function AttentionCard({
  label,
  href,
  count,
  active,
  tone,
  subtitle,
}: {
  label: string;
  href: string;
  count: number | string;
  active: boolean;
  tone: AttentionTone;
  subtitle: string;
}) {
  const styles = active
    ? ACTIVE_CARD_STYLES[tone]
    : {
        card: "border-border bg-bg hover:bg-surface",
        count: "text-muted",
      };
  return (
    <Link
      href={href}
      className={`flex flex-col justify-between rounded-lg border p-4 font-display transition-colors ${styles.card}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-semibold text-ink">{label}</span>
        <span className={`text-2xl font-semibold tabular-nums ${styles.count}`}>
          {typeof count === "number" ? count.toLocaleString() : count}
        </span>
      </div>
      <p className="mt-2 text-xs text-ink-secondary">{subtitle}</p>
    </Link>
  );
}

/**
 * The Rx worklists in one tile. Each count links to the clients list under
 * the same filter. Waiting requests count licenses, so the number reads apart
 * from the member Rx requests on the approvals tile; the rest count clients.
 */
function RxLicensesCard({
  counts,
  queue,
}: {
  counts: RxCounts | undefined;
  queue: ReviewItem[] | undefined;
}) {
  const active =
    counts !== undefined && RX_WORKLIST_IDS.some((id) => counts[id] > 0);
  const styles = active
    ? ACTIVE_CARD_STYLES.caution
    : { card: "border-border bg-bg", count: "text-muted" };
  const review = queue && licensesToReview(queue);
  return (
    <section
      aria-labelledby="overview-rx-licenses"
      className={`rounded-lg border p-4 font-display ${styles.card}`}
    >
      <h3
        id="overview-rx-licenses"
        className="text-sm font-semibold text-ink"
      >
        Rx licenses
      </h3>
      <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
        {RX_WORKLIST_IDS.map((id) => {
          const count = id === "requested" ? review?.total : counts?.[id];
          const label =
            id === "requested"
              ? count === 1
                ? "License to review"
                : "Licenses to review"
              : RX_FILTERS[id].label;
          return (
            <li key={id}>
              <Link
                href={clientsHref("all", id, "")}
                className="-mx-1 flex min-h-11 items-baseline gap-2 rounded-sm px-1 py-1 hover:bg-bg/60 sm:min-h-0"
              >
                <span
                  className={`text-xl font-semibold tabular-nums ${count ? styles.count : "text-muted"}`}
                >
                  {count === undefined ? "…" : count.toLocaleString()}
                </span>
                <span className="min-w-0">
                  <span className="text-sm text-ink-secondary underline-offset-2 hover:underline">
                    {label}
                  </span>
                  {id === "requested" && review && review.onApplication > 0 ? (
                    <span className="block text-xs text-ink-secondary">
                      {review.onApplication === 1
                        ? "1 on a new application"
                        : `${review.onApplication.toLocaleString()} on new applications`}
                    </span>
                  ) : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function requestKindBadge(item: ReviewItem) {
  switch (item.kind) {
    case "membership":
      return <Badge tone="caution">Membership</Badge>;
    case "pricing":
      return <Badge tone="info">Price request</Badge>;
    case "join_request":
      return <Badge tone="neutral">Team join</Badge>;
    case "rx_request":
      return item.request === "renewal" ? (
        <Badge tone="info">Rx renewal</Badge>
      ) : (
        <Badge tone="info">Rx request</Badge>
      );
  }
}

function requestSummary(item: ReviewItem): string {
  switch (item.kind) {
    case "membership":
      return [
        item.place ?? "New practice application",
        item.applicationType === "rx" ? "Rx application" : null,
      ]
        .filter(Boolean)
        .join(" · ");
    case "pricing":
      return `${item.priced} of ${item.products} ${item.products === 1 ? "product" : "products"} priced`;
    case "join_request":
      return item.contact?.name
        ? `${item.contact.name} (${item.email})`
        : item.email;
    case "rx_request":
      return item.request === "renewal" && item.license.renewal
        ? `${item.license.state} renewal · license ${item.license.renewal.number}`
        : `${item.license.state} license ${item.license.number}`;
  }
}

function requestKey(item: ReviewItem): string {
  switch (item.kind) {
    case "membership":
      return `membership:${item.clientId}`;
    case "pricing":
      return `pricing:${item.requestId}`;
    case "join_request":
      return `join:${item.clientId}:${item.email}`;
    case "rx_request":
      return `rx:${item.clientId}:${item.license.state}`;
  }
}

function PendingRequests({ queue }: { queue: ReviewItem[] }) {
  const preview = queue.slice(0, 5);
  return (
    <Section
      title={`Pending practice requests (${queue.length.toLocaleString()})`}
      actions={
        <Link href="/requests" className={`${linkClass} font-display text-sm`}>
          Open queue
        </Link>
      }
    >
      <ul className="divide-y divide-border rounded-lg border border-border bg-bg font-display text-sm">
        {preview.map((item) => (
          <li key={requestKey(item)}>
            <Link
              href={
                item.kind === "rx_request"
                  ? rxRequestHref(item.clientId, item.license.state)
                  : `/requests?show=${item.kind}`
              }
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-3 hover:bg-surface"
            >
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {requestKindBadge(item)}
                <span className="font-semibold text-ink">
                  {item.clientName}
                </span>
                <span className="truncate text-ink-secondary">
                  {requestSummary(item)}
                </span>
              </div>
              <span className="shrink-0 text-xs tabular-nums text-muted">
                {waitingAge(item.at)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {queue.length > preview.length ? (
        <p className="font-display text-xs text-muted">
          Showing oldest {preview.length} of {queue.length.toLocaleString()}.{" "}
          <Link href="/requests" className={linkClass}>
            Open queue
          </Link>
        </p>
      ) : null}
    </Section>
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

  const hasRows = (checkouts.rows?.length ?? 0) > 0;
  if (!hasRows && (held ?? 0) === 0 && !command.notice) {
    return null;
  }

  return (
    <Section title={`Paid checkouts held${held === null ? "" : ` (${held})`}`}>
      <p className="max-w-[65ch] text-sm text-ink-secondary">
        The shopper paid and the website order is saved, but the warehouse order
        could not be made. Fix the cause (list the product, add its wholesale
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

function OrderExceptions({ count }: { count: number | null }) {
  const { results, status } = usePaginatedQuery(
    api.fulfillment.ordersPage,
    { queue: "exception" },
    { initialNumItems: 8 },
  );

  if (results.length === 0 && (count ?? 0) === 0) {
    return null;
  }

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
