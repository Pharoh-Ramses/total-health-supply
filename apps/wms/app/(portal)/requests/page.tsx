"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { api } from "@ths/backend/api";
import {
  Badge,
  Empty,
  NoticeLine,
  PageHeader,
  Tabs,
  linkClass,
  primaryButton,
  secondaryButton,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import { PRICE_REQUEST_EDIT } from "../clients/[id]/table";

type Item = FunctionReturnType<typeof api.clients.reviewQueue>[number];
type Contact = NonNullable<Item["contact"]>;

const SHOWS = {
  all: { label: "All", keep: () => true },
  membership: { label: "Memberships", keep: (item: Item) => item.kind === "membership" },
  pricing: { label: "Price requests", keep: (item: Item) => item.kind === "pricing" },
} satisfies Record<string, { label: string; keep: (item: Item) => boolean }>;

type Show = keyof typeof SHOWS;

function showOf(raw: string | null): Show {
  return raw === "membership" || raw === "pricing" ? raw : "all";
}

const DAY = 24 * 60 * 60 * 1000;

function waiting(at: number): string {
  const days = Math.floor((Date.now() - at) / DAY);
  const date = new Date(at).toLocaleDateString("en-US", { dateStyle: "medium" });
  if (days < 1) return `Sent today · ${date}`;
  return `Waiting ${days} ${days === 1 ? "day" : "days"} · ${date}`;
}

function phoneText(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  const local = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  return local.length === 10
    ? `(${local.slice(0, 3)}) ${local.slice(3, 6)}-${local.slice(6)}`
    : raw;
}

export default function RequestsPage() {
  const params = useSearchParams();
  const show = showOf(params.get("show"));
  const queue = useQuery(api.clients.reviewQueue, {});
  const rows = queue?.filter(SHOWS[show].keep);

  return (
    <div className="space-y-6">
      <PageHeader title="Requests">
        Practices waiting on a membership decision or negotiated prices, oldest
        first. Call or email the contact, then decide here.
      </PageHeader>
      <Tabs
        label="Request type"
        items={(Object.keys(SHOWS) as Show[]).map((key) => ({
          href: key === "all" ? "/requests" : `/requests?show=${key}`,
          label: SHOWS[key].label,
          active: key === show,
          count: queue ? queue.filter(SHOWS[key].keep).length : null,
        }))}
      />
      {rows === undefined ? (
        <Empty>Loading requests…</Empty>
      ) : rows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border px-5 py-10 text-center">
          <p className="font-display text-sm font-medium text-ink">Nothing waiting.</p>
          <p className="mt-1 font-display text-sm text-ink-secondary">
            New memberships and price requests from the shop show up here.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((item) => (
            <li key={item.kind === "pricing" ? item.requestId : item.clientId}>
              {item.kind === "membership" ? (
                <MembershipCard item={item} />
              ) : (
                <PricingCard item={item} />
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
  badge,
  details,
  actions,
}: {
  item: Item;
  badge: ReactNode;
  details: ReactNode;
  actions: ReactNode;
}) {
  return (
    <article className="grid gap-4 rounded-lg border border-border bg-bg p-4 font-display text-sm sm:p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)_auto] lg:items-start">
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          {badge}
          <span className="text-xs tabular-nums text-muted">{waiting(item.at)}</span>
        </div>
        <h2 className="text-base font-semibold">
          <Link href={`/clients/${item.clientId}`} className="hover:text-primary hover:underline">
            {item.clientName}
          </Link>
        </h2>
        {item.place ? <p className="text-ink-secondary">{item.place}</p> : null}
        {details}
      </div>
      <ContactBlock contact={item.contact} />
      <div className="flex flex-wrap gap-2 lg:justify-end">{actions}</div>
    </article>
  );
}

function ContactBlock({ contact }: { contact: Contact | null }) {
  if (!contact) {
    return <p className="text-ink-secondary">No contact on file. Open the client for order history contacts.</p>;
  }
  return (
    <dl className="min-w-0 space-y-1 rounded-md bg-surface px-3 py-2">
      <dt className="text-xs text-muted">Contact</dt>
      {contact.name ? <dd className="font-medium text-ink">{contact.name}</dd> : null}
      <dd>
        <a className={`${linkClass} [overflow-wrap:anywhere]`} href={`mailto:${contact.email}`}>
          {contact.email}
        </a>
      </dd>
      {contact.phone ? (
        <dd>
          <a className={`${linkClass} tabular-nums`} href={`tel:${contact.phone}`}>
            {phoneText(contact.phone)}
          </a>
        </dd>
      ) : null}
    </dl>
  );
}

function MembershipCard({ item }: { item: Extract<Item, { kind: "membership" }> }) {
  const command = useCommand();
  const decide = (decision: "approve" | "decline") =>
    command.run(
      "client.decideMembership",
      { clientId: item.clientId, decision },
      () => (decision === "approve" ? `${item.clientName} is now a member.` : `Declined ${item.clientName}.`),
    );
  return (
    <Card
      item={item}
      badge={<Badge tone="caution">Membership</Badge>}
      details={
        <>
          {item.license ? (
            <p className="tabular-nums text-ink-secondary">
              License {item.license.number} · {item.license.state}
            </p>
          ) : null}
          {item.possibleDuplicateOf ? (
            <p role="note" className="rounded-md bg-warning-bg px-2 py-1 text-warning-ink">
              May be the same business as{" "}
              <Link href={`/clients/${item.possibleDuplicateOf._id}`} className="font-medium underline underline-offset-2">
                {item.possibleDuplicateOf.name}
              </Link>
              . Check before approving.
            </p>
          ) : null}
          <NoticeLine notice={command.notice} />
        </>
      }
      actions={
        <>
          <button type="button" className={secondaryButton} disabled={command.busy} onClick={() => void decide("decline")}>
            Decline
          </button>
          <button type="button" className={primaryButton} disabled={command.busy} onClick={() => void decide("approve")}>
            Approve
          </button>
        </>
      }
    />
  );
}

function PricingCard({ item }: { item: Extract<Item, { kind: "pricing" }> }) {
  const command = useCommand();
  return (
    <Card
      item={item}
      badge={<Badge tone="info">Price request</Badge>}
      details={
        <>
          <p className="tabular-nums text-ink-secondary">
            {item.priced} of {item.products} {item.products === 1 ? "product" : "products"} priced
          </p>
          <NoticeLine notice={command.notice} />
        </>
      }
      actions={
        <>
          <Link
            href={`/clients/${item.clientId}?tab=prices&edit=${PRICE_REQUEST_EDIT}#client-history`}
            className={secondaryButton}
          >
            Set prices
          </Link>
          <button
            type="button"
            className={primaryButton}
            disabled={command.busy}
            onClick={() =>
              void command.run(
                "client.closePriceRequest",
                { requestId: item.requestId },
                () => `Marked ${item.clientName}'s request priced.`,
              )
            }
          >
            Mark priced
          </button>
        </>
      }
    />
  );
}
