"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";

import { api } from "@ths/backend/api";

import {
  DeclineMembershipDialog,
  MergeDuplicateDialog,
  REFERRAL_LABELS,
  formatPhone,
  waitingAge,
} from "@/components/membership-dialogs";
import { Segmented } from "@/components/list-controls";
import { RxReview, useToday } from "@/components/rx-review";
import {
  Badge,
  Empty,
  NoticeLine,
  PageHeader,
  Tabs,
  linkClass,
  primaryButton,
  secondaryButton,
  type Notice,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import { rxOrders } from "@/lib/rx-approval";

import { PRICE_REQUEST_EDIT } from "../clients/[id]/table";

type Item = FunctionReturnType<typeof api.clients.reviewQueue>[number];
type Contact = NonNullable<Item["contact"]>;
type MembershipItem = Extract<Item, { kind: "membership" }>;

const SHOWS = {
  all: { label: "All", keep: () => true },
  membership: {
    label: "Memberships",
    keep: (item: Item) => item.kind === "membership",
  },
  pricing: {
    label: "Price requests",
    keep: (item: Item) => item.kind === "pricing",
  },
  join_request: {
    label: "Team join requests",
    keep: (item: Item) => item.kind === "join_request",
  },
  rx_request: {
    label: "Rx requests",
    keep: (item: Item) => item.kind === "rx_request",
  },
} satisfies Record<string, { label: string; keep: (item: Item) => boolean }>;

type Show = keyof typeof SHOWS;

const isRequested = (license: MembershipItem["licenses"][number]) =>
  license.review.status === "requested";

/** Membership applications by type: an Rx application also asks for Rx approval. */
const TYPES = {
  all: { label: "All", keep: () => true },
  general: {
    label: "General",
    keep: (item: MembershipItem) => !item.licenses.some(isRequested),
  },
  rx: {
    label: "Rx",
    keep: (item: MembershipItem) => item.licenses.some(isRequested),
  },
} satisfies Record<
  string,
  { label: string; keep: (item: MembershipItem) => boolean }
>;

type Type = keyof typeof TYPES;

function typeOf(raw: string | null): Type {
  return raw === "general" || raw === "rx" ? raw : "all";
}

const EMPTY: Record<Show, string> = {
  all: "New memberships, price requests, team join requests, and Rx requests from the shop show up here.",
  membership: "New practice applications from the shop show up here.",
  pricing: "Practices that ask for their own prices show up here.",
  join_request:
    "People who sign up with a work email at an existing practice show up here.",
  rx_request:
    "Practices that ask for Rx approval from their account show up here. A new applicant's Rx request stays on its membership card.",
};

const KINDS: Array<{ kind: Item["kind"]; badge: ReactNode; text: string }> = [
  {
    kind: "membership",
    badge: <Badge tone="caution">Membership</Badge>,
    text: "A new practice signed up on the shop. Until you approve it, it buys at regular shop prices. Approving unlocks its negotiated prices and recurring orders, and lets it invite its own team. Check the license and address, and watch for a duplicate of a client we already have. An Rx application also asks for Rx approval: verify or decline its license in the same card.",
  },
  {
    kind: "pricing",
    badge: <Badge tone="info">Price request</Badge>,
    text: "A practice picked products and asked for its own prices on them. Set the prices on the client's Prices tab, then mark it priced. For an approved practice, that emails the person who asked.",
  },
  {
    kind: "join_request",
    badge: <Badge tone="neutral">Team join</Badge>,
    text: "Someone signed up on the shop with a work email on the same domain as people already at this practice, so the shop asked to add them. Approve if they belong there; they then order under the practice's account and see its prices. People a practice invites from its own account join right away and never show up here.",
  },
  {
    kind: "rx_request",
    badge: <Badge tone="info">Rx request</Badge>,
    text: "A practice asked for Rx approval in a state. State law requires a verified prescriber license before THS ships prescription products. Look the license up with the state board, then verify it with the expiry the board lists, or decline it with a reason the practice can act on.",
  },
];

function RequestKinds({ show }: { show: Show }) {
  const kinds =
    show === "all" ? KINDS : KINDS.filter((entry) => entry.kind === show);
  return (
    <dl className="space-y-3 rounded-lg border border-border bg-surface px-4 py-3 font-display text-sm">
      {kinds.map((entry) => (
        <div
          key={entry.kind}
          className="grid gap-1.5 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-4"
        >
          <dt className="sm:pt-0.5">{entry.badge}</dt>
          <dd className="max-w-[75ch] text-ink-secondary">{entry.text}</dd>
        </div>
      ))}
    </dl>
  );
}

function showOf(raw: string | null): Show {
  return raw === "membership" ||
    raw === "pricing" ||
    raw === "join_request" ||
    raw === "rx_request"
    ? raw
    : "all";
}

function itemKey(item: Item): string {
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

export default function RequestsPage() {
  const params = useSearchParams();
  const show = showOf(params.get("show"));
  const type = typeOf(params.get("type"));
  const queue = useQuery(api.clients.reviewQueue, {});
  const memberships = queue?.filter(
    (item): item is MembershipItem => item.kind === "membership",
  );
  const rows = queue?.filter(
    (item) =>
      SHOWS[show].keep(item) &&
      (show !== "membership" ||
        item.kind !== "membership" ||
        TYPES[type].keep(item)),
  );
  const [pageNotice, setPageNotice] = useState<Notice>(null);

  return (
    <div className="space-y-6">
      <PageHeader title="Approvals & Pricing">
        Practice memberships, negotiated price requests, team join requests,
        and Rx requests waiting on staff, oldest first.
      </PageHeader>

      {pageNotice ? (
        <div
          role={pageNotice.tone === "error" ? "alert" : "status"}
          className={[
            "flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 font-display text-sm",
            pageNotice.tone === "error"
              ? "border-danger/40 bg-danger-subtle text-danger"
              : "border-accent/40 bg-accent-subtle text-success-ink",
          ].join(" ")}
        >
          <p className="min-w-0 font-medium">{pageNotice.text}</p>
          <button
            type="button"
            className="shrink-0 rounded-md px-2 py-1 text-xs font-medium underline underline-offset-2 hover:opacity-80"
            onClick={() => setPageNotice(null)}
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <Tabs
        label="Request type"
        items={(Object.keys(SHOWS) as Show[]).map((key) => ({
          href: key === "all" ? "/requests" : `/requests?show=${key}`,
          label: SHOWS[key].label,
          active: key === show,
          count: queue ? queue.filter(SHOWS[key].keep).length : null,
        }))}
      />

      {show === "membership" ? (
        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
          <span className="font-display text-sm font-medium text-ink-secondary">
            Type
          </span>
          <Segmented
            label="Application type"
            value={type}
            options={(Object.keys(TYPES) as Type[]).map((id) => ({
              id,
              label: TYPES[id].label,
              count: memberships?.filter(TYPES[id].keep).length ?? null,
            }))}
            onChange={(next) =>
              window.history.replaceState(
                null,
                "",
                next === "all"
                  ? "/requests?show=membership"
                  : `/requests?show=membership&type=${next}`,
              )
            }
          />
        </div>
      ) : null}

      <RequestKinds show={show} />

      {rows === undefined ? (
        <Empty>Loading requests…</Empty>
      ) : rows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border px-5 py-10 text-center">
          <p className="font-display text-sm font-medium text-ink">
            {show === "membership" && type !== "all"
              ? `No ${TYPES[type].label} applications waiting.`
              : "Nothing waiting."}
          </p>
          <p className="mt-1 font-display text-sm text-ink-secondary">
            {EMPTY[show]}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((item) => (
            <li key={itemKey(item)}>
              {item.kind === "membership" ? (
                <MembershipCard item={item} onResolved={setPageNotice} />
              ) : item.kind === "pricing" ? (
                <PricingCard item={item} onResolved={setPageNotice} />
              ) : item.kind === "rx_request" ? (
                <RxRequestCard item={item} onResolved={setPageNotice} />
              ) : (
                <JoinRequestCard item={item} onResolved={setPageNotice} />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Card({
  item,
  badges,
  details,
  actions,
  extra,
}: {
  item: Item;
  badges: ReactNode;
  details: ReactNode;
  actions: ReactNode;
  /** A full-width section under the card, for the Rx license review. */
  extra?: ReactNode;
}) {
  return (
    <article className="grid gap-4 rounded-lg border border-border bg-bg p-4 font-display text-sm sm:p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)_auto] lg:items-start">
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          {badges}
          <span className="text-xs tabular-nums text-muted">
            {waitingAge(item.at)}
          </span>
        </div>
        <h2 className="text-base font-semibold">
          <Link
            href={`/clients/${item.clientId}`}
            className="hover:text-primary hover:underline"
          >
            {item.clientName}
          </Link>
        </h2>
        {item.place && !(item.kind === "membership" && item.address) ? (
          <p className="text-ink-secondary">{item.place}</p>
        ) : null}
        {details}
      </div>
      <ContactBlock contact={item.contact} />
      <div className="flex flex-wrap gap-2 empty:hidden lg:justify-end">
        {actions}
      </div>
      {extra ? (
        <div className="min-w-0 border-t border-border pt-4 lg:col-span-3">
          {extra}
        </div>
      ) : null}
    </article>
  );
}

function ContactBlock({ contact }: { contact: Contact | null }) {
  if (!contact) {
    return (
      <p className="text-ink-secondary">
        No contact on file. Open the client for order history contacts.
      </p>
    );
  }
  return (
    <dl className="min-w-0 space-y-1 rounded-md bg-surface px-3 py-2">
      <dt className="text-xs text-muted">Contact</dt>
      {contact.name ? (
        <dd className="font-medium text-ink">{contact.name}</dd>
      ) : null}
      <dd>
        <a
          className={`${linkClass} [overflow-wrap:anywhere]`}
          href={`mailto:${contact.email}`}
        >
          {contact.email}
        </a>
      </dd>
      {contact.phone ? (
        <dd>
          <a
            className={`${linkClass} tabular-nums`}
            href={`tel:${contact.phone}`}
          >
            {formatPhone(contact.phone)}
          </a>
        </dd>
      ) : null}
    </dl>
  );
}

function MembershipCard({
  item,
  onResolved,
}: {
  item: Extract<Item, { kind: "membership" }>;
  onResolved: (notice: NonNullable<Notice>) => void;
}) {
  const command = useCommand();
  const today = useToday();
  const declineDialog = useRef<HTMLDialogElement>(null);
  const mergeDialog = useRef<HTMLDialogElement>(null);
  const dup = item.possibleDuplicateOf;
  const rx = item.licenses.filter(isRequested);
  // An Rx request outlives the membership decision; say where it went.
  const rxLeft =
    rx.length > 0
      ? ` Its Rx request for ${rx.map((license) => license.state).join(", ")} is now under Rx requests.`
      : "";
  const claimIsRequested = rx.some(
    (license) =>
      license.state === item.license?.state &&
      license.number === item.license.number,
  );

  async function onApprove() {
    const outcome = await command.run("client.decideMembership", {
      clientId: item.clientId,
      decision: "approve",
    });
    if (outcome.ok) {
      onResolved({ tone: "ok", text: `Approved ${item.clientName}.${rxLeft}` });
    }
  }

  async function onDecline(reason: string | undefined): Promise<boolean> {
    const outcome = await command.run("client.decideMembership", {
      clientId: item.clientId,
      decision: "decline",
      ...(reason ? { reason } : {}),
    });
    if (outcome.ok) {
      onResolved({ tone: "ok", text: `Declined ${item.clientName}.${rxLeft}` });
    }
    return outcome.ok;
  }

  async function onMerge(): Promise<boolean> {
    if (!dup) return false;
    const outcome = await command.run("client.mergeIntoExisting", {
      pendingClientId: item.clientId,
      targetClientId: dup._id,
    });
    if (outcome.ok) {
      onResolved({
        tone: "ok",
        text: `Linked ${item.clientName} to ${dup.name}.`,
      });
    }
    return outcome.ok;
  }

  return (
    <>
      <Card
        item={item}
        badges={
          <>
            <Badge tone="caution">Membership</Badge>
            {rx.length > 0 ? (
              <Badge tone="info">Rx</Badge>
            ) : (
              <Badge tone="neutral">General</Badge>
            )}
            {item.hasOpenPriceRequest ? (
              <Badge tone="info">Has open price request</Badge>
            ) : null}
          </>
        }
        details={
          <div className="space-y-1.5">
            {item.address ? (
              <address className="not-italic text-ink-secondary">
                <span className="block">
                  {[item.address.address1, item.address.address2]
                    .filter(Boolean)
                    .join(", ")}
                </span>
                <span className="block">
                  {item.address.city}, {item.address.state}{" "}
                  {item.address.postcode}
                  {item.address.country !== "US"
                    ? ` · ${item.address.country}`
                    : ""}
                </span>
              </address>
            ) : null}
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-secondary">
              {item.license && !claimIsRequested ? (
                <span className="tabular-nums">
                  License {item.license.number} · {item.license.state}
                </span>
              ) : null}
              {item.salesperson ? (
                <span>Salesperson: {item.salesperson.name}</span>
              ) : null}
              {item.referral ? (
                <span>
                  Heard via {REFERRAL_LABELS[item.referral.source]}
                  {item.referral.detail ? ` · ${item.referral.detail}` : ""}
                </span>
              ) : null}
              {item.savedCount > 0 ? (
                <span className="tabular-nums">
                  {item.savedCount} saved{" "}
                  {item.savedCount === 1 ? "product" : "products"}
                </span>
              ) : null}
            </div>
            {dup ? (
              <div
                role="note"
                className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-warning-bg px-3 py-2 text-warning-ink"
              >
                <p className="min-w-0">
                  May be the same business as{" "}
                  <Link
                    href={`/clients/${dup._id}`}
                    className="font-medium underline underline-offset-2"
                  >
                    {dup.name}
                  </Link>
                  . Check before approving.
                </p>
                {dup.canMerge ? (
                  <button
                    type="button"
                    className="inline-flex h-8 shrink-0 items-center rounded-md border border-warning-ink/30 bg-bg px-3 font-display text-xs font-medium text-ink hover:bg-surface disabled:opacity-60"
                    disabled={command.busy}
                    onClick={() => {
                      command.setNotice(null);
                      mergeDialog.current?.showModal();
                    }}
                  >
                    Link to existing
                  </button>
                ) : null}
              </div>
            ) : null}
            <NoticeLine notice={command.notice} />
          </div>
        }
        actions={
          <>
            <button
              type="button"
              className={secondaryButton}
              disabled={command.busy}
              onClick={() => {
                command.setNotice(null);
                declineDialog.current?.showModal();
              }}
            >
              Decline…
            </button>
            <button
              type="button"
              className={primaryButton}
              disabled={command.busy}
              onClick={() => void onApprove()}
            >
              Approve
            </button>
          </>
        }
        extra={
          rx.length > 0 ? (
            <section
              aria-label={`${item.clientName} Rx approval`}
              className="space-y-3"
            >
              <div>
                <h3 className="font-medium text-ink">Rx approval</h3>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  They also asked for Rx approval. Decide the license on its
                  own: it does not wait on the membership.
                  {item.rxHistory
                    ? ` ${rxOrders(item.rxHistory, today)}.`
                    : ""}
                </p>
              </div>
              <ul className="space-y-4">
                {rx.map((license) => (
                  <li key={license.state}>
                    <RxReview
                      clientId={item.clientId}
                      clientName={item.clientName}
                      license={license}
                      onResolved={(text) => onResolved({ tone: "ok", text })}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ) : null
        }
      />
      <DeclineMembershipDialog
        dialogRef={declineDialog}
        clientName={item.clientName}
        busy={command.busy}
        notice={command.notice}
        onConfirm={onDecline}
      />
      {dup?.canMerge ? (
        <MergeDuplicateDialog
          dialogRef={mergeDialog}
          pendingName={item.clientName}
          targetName={dup.name}
          busy={command.busy}
          notice={command.notice}
          onConfirm={onMerge}
        />
      ) : null}
    </>
  );
}

const MEMBERSHIP_BADGE: Record<
  "approved" | "pending" | "declined" | "none",
  { label: string; tone: "positive" | "caution" | "neutral" }
> = {
  approved: { label: "Member", tone: "positive" },
  pending: { label: "Membership pending", tone: "caution" },
  declined: { label: "Membership declined", tone: "neutral" },
  none: { label: "No membership", tone: "neutral" },
};

function RxRequestCard({
  item,
  onResolved,
}: {
  item: Extract<Item, { kind: "rx_request" }>;
  onResolved: (notice: NonNullable<Notice>) => void;
}) {
  const today = useToday();
  const membership = MEMBERSHIP_BADGE[item.membershipStatus ?? "none"];
  return (
    <Card
      item={item}
      badges={
        <>
          <Badge tone="info">Rx request</Badge>
          <Badge tone={membership.tone}>{membership.label}</Badge>
        </>
      }
      details={
        item.rxHistory ? (
          <p className="tabular-nums text-ink-secondary">
            {rxOrders(item.rxHistory, today)}
          </p>
        ) : null
      }
      actions={null}
      extra={
        <RxReview
          clientId={item.clientId}
          clientName={item.clientName}
          license={item.license}
          onResolved={(text) => onResolved({ tone: "ok", text })}
        />
      }
    />
  );
}

function JoinRequestCard({
  item,
  onResolved,
}: {
  item: Extract<Item, { kind: "join_request" }>;
  onResolved: (notice: NonNullable<Notice>) => void;
}) {
  const command = useCommand();
  const person = item.contact?.name ?? item.email;

  async function onApprove() {
    const outcome = await command.run("client.approveUser", {
      clientId: item.clientId,
      email: item.email,
    });
    if (outcome.ok) {
      onResolved({
        tone: "ok",
        text: `Approved ${person} to join ${item.clientName}.`,
      });
    }
  }

  async function onDecline() {
    const outcome = await command.run("client.declineUser", {
      clientId: item.clientId,
      email: item.email,
    });
    if (outcome.ok) {
      onResolved({
        tone: "ok",
        text: `Declined ${person} from ${item.clientName}.`,
      });
    }
  }

  return (
    <Card
      item={item}
      badges={<Badge tone="neutral">Team join</Badge>}
      details={
        <>
          <p className="text-ink-secondary">
            Signed up with an @{item.email.split("@")[1]} email, which matches
            people already at this practice. Approving lets them buy under its
            account.
          </p>
          <NoticeLine notice={command.notice} />
        </>
      }
      actions={
        <>
          <button
            type="button"
            className={secondaryButton}
            disabled={command.busy}
            onClick={() => void onDecline()}
          >
            Decline
          </button>
          <button
            type="button"
            className={primaryButton}
            disabled={command.busy}
            onClick={() => void onApprove()}
          >
            Approve
          </button>
        </>
      }
    />
  );
}

function PricingCard({
  item,
  onResolved,
}: {
  item: Extract<Item, { kind: "pricing" }>;
  onResolved: (notice: NonNullable<Notice>) => void;
}) {
  const command = useCommand();
  const membershipPending = item.membershipStatus === "pending";

  async function onApproveMembership() {
    const outcome = await command.run("client.decideMembership", {
      clientId: item.clientId,
      decision: "approve",
    });
    if (outcome.ok) {
      onResolved({
        tone: "ok",
        text: `Approved ${item.clientName}'s membership.`,
      });
    }
  }

  async function onMarkPriced() {
    const outcome = await command.run("client.closePriceRequest", {
      requestId: item.requestId,
    });
    if (outcome.ok) {
      onResolved({
        tone: "ok",
        text: `Marked ${item.clientName}'s price request priced.`,
      });
    }
  }

  return (
    <Card
      item={item}
      badges={
        <>
          <Badge tone="info">Price request</Badge>
          {membershipPending ? (
            <Badge tone="caution">Membership pending</Badge>
          ) : null}
        </>
      }
      details={
        <>
          <p className="tabular-nums text-ink-secondary">
            {item.priced} of {item.products}{" "}
            {item.products === 1 ? "product" : "products"} priced
          </p>
          <NoticeLine notice={command.notice} />
        </>
      }
      actions={
        <>
          {membershipPending ? (
            <button
              type="button"
              className={secondaryButton}
              disabled={command.busy}
              onClick={() => void onApproveMembership()}
            >
              Approve membership
            </button>
          ) : null}
          <Link
            href={`/clients/${item.clientId}?tab=prices&edit=${PRICE_REQUEST_EDIT}#client-history`}
            className={secondaryButton}
          >
            Set prices
          </Link>
          <button
            type="button"
            className={primaryButton}
            disabled={command.busy || item.priced < item.products}
            onClick={() => void onMarkPriced()}
          >
            Mark priced
          </button>
        </>
      }
    />
  );
}
