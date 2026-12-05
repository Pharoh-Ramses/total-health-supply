"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { api } from "@ths/backend/api";
import type { LicenseChoice } from "@ths/backend/licenses";

import {
  DeclineMembershipDialog,
  MergeDuplicateDialog,
  REFERRAL_LABELS,
  declinedText,
  formatPhone,
  waitingAge,
} from "@/components/membership-dialogs";
import { Segmented } from "@/components/list-controls";
import {
  RxReview,
  licenseBadge,
  useToday,
} from "@/components/rx-review";
import { useStaffName } from "@/components/staff-directory";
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
import {
  byState,
  calendarDay,
  decidedText,
  hasPendingRenewal,
  isExpired,
  listed,
  nextCardCandidates,
  rxOrders,
  rxRequestAnchor,
  rxRequestHref,
} from "@/lib/rx-approval";

import { PRICE_REQUEST_EDIT } from "../clients/[id]/table";

type Item = FunctionReturnType<typeof api.clients.reviewQueue>[number];
type Contact = NonNullable<Item["contact"]>;
type MembershipItem = Extract<Item, { kind: "membership" }>;
type StaffLicense = MembershipItem["licenses"][number];

/** The page's result banner. `link` leads to where the work moved, such as the Rx requests tab. */
type PageNotice = {
  tone: "ok" | "error";
  text: string;
  link?: { href: string; label: string };
};

/**
 * How a card reports a finished decision. Passing `removedKey` moves keyboard
 * focus to the next surviving card once the decided card leaves the active list,
 * while the always-mounted status banner announces the result above.
 */
type Announce = (
  notice: PageNotice,
  options?: { removedKey?: string },
) => void;

/** This page's own URL, so a client page can lead back to it. */
const FromHere = createContext("/requests");

/** Registers each queue card element by `itemKey` so focus can advance to the next surviving card. */
const RegisterCard = createContext<
  (key: string, node: HTMLElement | null) => void
>(() => {});
const FocusedCard = createContext<{
  key: string | null;
  clear: () => void;
}>({ key: null, clear: () => {} });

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

const isWaiting = (license: StaffLicense) =>
  license.review.status === "requested" || hasPendingRenewal(license);

/**
 * Membership applications by type. An Rx application asked for Rx approval,
 * and stays one after staff decide its license, until the membership is decided.
 */
const TYPES = {
  all: { label: "All", keep: () => true },
  general: {
    label: "General",
    keep: (item: MembershipItem) => item.applicationType === "general",
  },
  rx: {
    label: "Rx",
    keep: (item: MembershipItem) => item.applicationType === "rx",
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
    text: "A practice asked for Rx approval or sent a renewed license in a state. State law requires a verified prescriber license before THS ships prescription products. Look the license up with the state board, then verify it with the expiry the board lists, or decline it with a reason the practice can act on.",
  },
];

/** What each kind of request asks of staff, folded away so the queue starts high on the page. */
function RequestKinds({ show }: { show: Show }) {
  const kinds =
    show === "all" ? KINDS : KINDS.filter((entry) => entry.kind === show);
  return (
    <details className="group rounded-lg border border-border bg-surface font-display text-sm">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-4 py-2 font-medium text-ink-secondary hover:text-ink [&::-webkit-details-marker]:hidden">
        {show === "all"
          ? "What each request type asks of you"
          : "What this request type asks of you"}
        <svg
          viewBox="0 0 16 16"
          className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180"
          aria-hidden="true"
        >
          <path
            d="M4.5 6.5L8 10l3.5-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </summary>
      <dl className="space-y-3 border-t border-border px-4 py-3">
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
    </details>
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
  const here = params.toString() === "" ? "/requests" : `/requests?${params}`;
  const [pageNotice, setPageNotice] = useState<PageNotice | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef(new Map<string, HTMLElement>());
  const emptyRef = useRef<HTMLDivElement>(null);
  const currentKeysRef = useRef<string[]>([]);
  const snapshotByKeyRef = useRef(new Map<string, string[]>());
  const pendingFocusRef = useRef<{
    removedKey: string;
    candidates: string[];
  } | null>(null);
  const [focusTrigger, setFocusTrigger] = useState(0);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);

  const registerCard = useCallback((key: string, node: HTMLElement | null) => {
    if (node) cardRefs.current.set(key, node);
    else cardRefs.current.delete(key);
  }, []);

  // Cancel any pending card-advance focus when staff switch tabs or filters.
  useEffect(() => {
    pendingFocusRef.current = null;
  }, [show, type]);

  const topClearance = useCallback(() => {
    const mobileHeader = document.querySelector("header");
    const headerRect = mobileHeader?.getBoundingClientRect();
    const headerBottom =
      headerRect && headerRect.height > 0 && headerRect.top <= 1
        ? headerRect.bottom
        : 0;
    const noticeRect = noticeRef.current?.getBoundingClientRect();
    const stickyTop = window.innerWidth >= 1024 ? 12 : 80;
    const pinnedNoticeBottom =
      noticeRect && noticeRect.height > 0 ? stickyTop + noticeRect.height : 0;
    return Math.max(headerBottom, pinnedNoticeBottom) + 12;
  }, []);

  const revealCard = useCallback(
    (card: HTMLElement, alwaysAlign: boolean) => {
      const clearance = topClearance();
      const rect = card.getBoundingClientRect();
      if (alwaysAlign || rect.top < clearance || rect.bottom > window.innerHeight) {
        window.scrollTo({
          top: Math.max(0, window.scrollY + rect.top - clearance),
          behavior: "auto",
        });
      }
      card.focus({ preventScroll: true });
    },
    [topClearance],
  );

  // Snapshot rendered card order and move focus to the next surviving card once a decided card leaves.
  useEffect(() => {
    if (rows === undefined) return;
    const keys = rows.map(itemKey);
    currentKeysRef.current = keys;
    for (const key of keys) {
      snapshotByKeyRef.current.set(key, keys);
    }
    const pending = pendingFocusRef.current;
    if (!pending || keys.includes(pending.removedKey)) return;
    pendingFocusRef.current = null;
    const targetKey =
      pending.candidates.find((key) => keys.includes(key)) ?? keys[0] ?? null;
    if (targetKey) {
      setFocusedKey(targetKey);
      const node = cardRefs.current.get(targetKey);
      if (node) {
        requestAnimationFrame(() => revealCard(node, false));
      }
    } else {
      setFocusedKey(null);
      emptyRef.current?.focus();
    }
  }, [rows, focusTrigger, revealCard]);

  const announce: Announce = (notice, options) => {
    if (options?.removedKey) {
      const removedKey = options.removedKey;
      const keys = currentKeysRef.current.includes(removedKey)
        ? currentKeysRef.current
        : (snapshotByKeyRef.current.get(removedKey) ?? currentKeysRef.current);
      pendingFocusRef.current = {
        removedKey,
        candidates: nextCardCandidates(keys, removedKey),
      };
      setFocusTrigger((count) => count + 1);
    }
    setPageNotice(notice);
  };
  // A link to one Rx request lands on its card once the queue renders it.
  const arrived = useRef<string | null>(null);
  useEffect(() => {
    const anchor = window.location.hash.slice(1);
    if (anchor === "") {
      arrived.current = null;
      return;
    }
    if (arrived.current === anchor) return;
    const card = document.getElementById(anchor);
    if (!card) return;
    arrived.current = anchor;
    const matched = rows?.find(
      (item) =>
        item.kind === "rx_request" &&
        rxRequestAnchor(item.clientId, item.license.state) === anchor,
    );
    requestAnimationFrame(() => {
      if (matched) setFocusedKey(itemKey(matched));
      revealCard(card, true);
    });
  }, [rows, params, revealCard]);

  return (
    <div className="space-y-6">
      <PageHeader title="Approvals & Pricing">
        Practice memberships, negotiated price requests, team join requests, and
        Rx requests waiting on staff, oldest first.
      </PageHeader>

      <div
        ref={noticeRef}
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={pageNotice ? "sticky top-20 z-20 lg:top-3" : "!mt-0"}
      >
        {pageNotice ? (
          <div
            role={pageNotice.tone === "error" ? "alert" : undefined}
            className={[
              "flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border px-4 py-3 font-display text-sm shadow-sm",
              pageNotice.tone === "error"
                ? "border-danger/40 bg-danger-subtle text-danger"
                : "border-accent/40 bg-accent-subtle text-success-ink",
            ].join(" ")}
          >
            <p className="min-w-0 font-medium">
              {pageNotice.text}
              {pageNotice.link ? (
                <>
                  {" "}
                  <Link
                    href={pageNotice.link.href}
                    className="underline underline-offset-2 hover:opacity-80"
                  >
                    {pageNotice.link.label}
                  </Link>
                </>
              ) : null}
            </p>
            <button
              type="button"
              className="-mx-2 inline-flex h-11 shrink-0 items-center rounded-md px-2 text-xs font-medium underline underline-offset-2 hover:opacity-80 sm:ml-0 sm:h-8"
              onClick={() => setPageNotice(null)}
            >
              Dismiss
            </button>
          </div>
        ) : null}
      </div>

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
        <div
          ref={emptyRef}
          tabIndex={-1}
          className="rounded-lg border border-dashed border-border px-5 py-10 text-center focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
        >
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
        <FromHere.Provider value={here}>
          <RegisterCard.Provider value={registerCard}>
            <FocusedCard.Provider
              value={{ key: focusedKey, clear: () => setFocusedKey(null) }}
            >
              <ul className="space-y-3">
                {rows.map((item) => (
                  <li key={itemKey(item)}>
                    {item.kind === "membership" ? (
                      <MembershipCard item={item} announce={announce} />
                    ) : item.kind === "pricing" ? (
                      <PricingCard item={item} announce={announce} />
                    ) : item.kind === "rx_request" ? (
                      <RxRequestCard item={item} announce={announce} />
                    ) : (
                      <JoinRequestCard item={item} announce={announce} />
                    )}
                  </li>
                ))}
              </ul>
            </FocusedCard.Provider>
          </RegisterCard.Provider>
        </FromHere.Provider>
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
  anchor,
}: {
  item: Item;
  badges: ReactNode;
  details: ReactNode;
  actions: ReactNode;
  /** A full-width section under the card, for the Rx license review. */
  extra?: ReactNode;
  /** An id that links land on. The card then takes focus on arrival. */
  anchor?: string;
}) {
  const from = useContext(FromHere);
  const registerCard = useContext(RegisterCard);
  const focused = useContext(FocusedCard);
  const queueKey = itemKey(item);
  const isProgrammaticallyFocused = focused.key === queueKey;
  return (
    <article
      ref={(node) => {
        registerCard(queueKey, node);
      }}
      id={anchor}
      tabIndex={-1}
      onBlur={(event) => {
        if (isProgrammaticallyFocused && event.target === event.currentTarget) {
          focused.clear();
        }
      }}
      onPointerDown={() => {
        if (isProgrammaticallyFocused) focused.clear();
      }}
      className={`grid scroll-mt-24 gap-4 rounded-lg border bg-bg p-4 font-display text-sm focus:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30 sm:p-5 lg:items-start ${
        isProgrammaticallyFocused
          ? "border-primary ring-2 ring-primary/30"
          : "border-border"
      } ${
        actions
          ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)_auto]"
          : "lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]"
      }`}
    >
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          {badges}
          <span className="text-xs tabular-nums text-muted">
            {waitingAge(item.at)}
          </span>
        </div>
        <h2 className="text-base font-semibold">
          <Link
            href={`/clients/${item.clientId}?from=${encodeURIComponent(from)}`}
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
      {actions ? (
        <div className="flex flex-wrap gap-2 lg:justify-end">{actions}</div>
      ) : null}
      {extra ? (
        <div
          className={`min-w-0 border-t border-border pt-4 ${actions ? "lg:col-span-3" : "lg:col-span-2"}`}
        >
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

/** What a decided license on an application says, in one line with its badge. */
function DecidedLicense({ license }: { license: StaffLicense }) {
  const today = useToday();
  const nameOf = useStaffName();
  const { review } = license;
  if (review.status === "requested") return null;
  const badge = licenseBadge(review, today);
  return (
    <li className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <Badge tone={badge.tone}>{badge.label}</Badge>
      <span className="min-w-0 text-ink-secondary [overflow-wrap:anywhere]">
        {decidedText(license.state, review, nameOf, today)}
        <span className="tabular-nums text-muted">
          {" "}
          · License {license.number}
        </span>
      </span>
    </li>
  );
}

function MembershipCard({
  item,
  announce,
}: {
  item: MembershipItem;
  announce: Announce;
}) {
  const command = useCommand();
  const today = useToday();
  const declineDialog = useRef<HTMLDialogElement>(null);
  const mergeTrigger = useRef<HTMLButtonElement>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const approveButton = useRef<HTMLButtonElement>(null);
  const dup = item.possibleDuplicateOf;
  const rx = item.applicationType === "rx";
  const licenses = byState(item.licenses);
  const requested = licenses.filter(isWaiting);
  const decided = licenses.filter((license) => !isWaiting(license));
  const current = decided.flatMap((license) =>
    license.review.status === "verified" && !isExpired(license.review, today)
      ? [`${license.state} until ${calendarDay(license.review.expiresOn, today)}`]
      : [],
  );
  const claimOnFile =
    rx &&
    item.licenses.some(
      (license) =>
        license.state === item.license?.state &&
        license.number === item.license.number,
    );

  async function onApprove() {
    const outcome = await command.run("client.decideMembership", {
      clientId: item.clientId,
      decision: "approve",
    });
    if (!outcome.ok) return;
    const access =
      current.length > 0
        ? ` They can order prescription products for ${listed(current)}.`
        : "";
    // An open request outlives the membership decision and moves to its own tab.
    announce(
      requested.length > 0
        ? {
            tone: "ok",
            text: `Approved ${item.clientName}.${access} Its Rx ${requested.length === 1 ? "request" : "requests"} for ${listed(requested.map((license) => license.state))} ${requested.length === 1 ? "is" : "are"} now under Rx requests.`,
            link: {
              href: rxRequestHref(item.clientId, requested[0].state),
              label: `Review the ${requested[0].state} request`,
            },
          }
        : { tone: "ok", text: `Approved ${item.clientName}.${access}` },
      { removedKey: itemKey(item) },
    );
  }

  async function onDecline(reason: string | undefined): Promise<boolean> {
    const outcome = await command.run("client.decideMembership", {
      clientId: item.clientId,
      decision: "decline",
      ...(reason ? { reason } : {}),
    });
    if (outcome.ok) {
      announce(
        {
          tone: "ok",
          text: declinedText(item.clientName, outcome.result.rxClosed),
        },
        { removedKey: itemKey(item) },
      );
    }
    return outcome.ok;
  }

  async function onMerge(
    licenseChoices: LicenseChoice[],
  ): Promise<{ ok: boolean; code?: string }> {
    if (!dup) return { ok: false };
    const outcome = await command.run("client.mergeIntoExisting", {
      pendingClientId: item.clientId,
      targetClientId: dup._id,
      licenseChoices,
    });
    if (outcome.ok) {
      announce(
        {
          tone: "ok",
          text: `Linked ${item.clientName} to ${dup.name}.`,
          link: {
            href: `/clients/${dup._id}#rx-approval`,
            label: `View ${dup.name}'s Rx approval`,
          },
        },
        { removedKey: itemKey(item) },
      );
    }
    return outcome.ok ? { ok: true } : { ok: false, code: outcome.code };
  }

  /** A license decision leaves the membership to decide, so focus goes to its approval. */
  function onLicense(text: string) {
    announce({ tone: "ok", text });
    approveButton.current?.focus();
  }

  return (
    <>
      <Card
        item={item}
        badges={
          <>
            <Badge tone="caution">Membership</Badge>
            {rx ? (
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
              {item.license ? (
                <span className="tabular-nums">
                  License {item.license.number} · {item.license.state}
                  {claimOnFile ? " · also the prescriber license" : null}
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
                    ref={mergeTrigger}
                    type="button"
                    className="inline-flex h-11 shrink-0 items-center rounded-md border border-warning-ink/30 bg-bg px-3 font-display text-xs font-medium text-ink hover:bg-surface disabled:opacity-60 sm:h-9"
                    disabled={command.busy}
                    onClick={() => {
                      command.setNotice(null);
                      setMergeOpen(true);
                    }}
                  >
                    Link to existing…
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
              ref={approveButton}
              type="button"
              className={primaryButton}
              disabled={command.busy}
              onClick={() => void onApprove()}
            >
              Approve membership
            </button>
            <button
              type="button"
              className={secondaryButton}
              disabled={command.busy}
              onClick={() => {
                command.setNotice(null);
                declineDialog.current?.showModal();
              }}
            >
              Decline membership…
            </button>
          </>
        }
        extra={
          rx ? (
            <section
              aria-label={`${item.clientName} Rx approval`}
              className="space-y-3"
            >
              <div>
                <h3 className="font-medium text-ink">Rx approval</h3>
                <p className="mt-0.5 text-xs text-ink-secondary">
                  {requested.length > 0
                    ? "They also asked for Rx approval. Decide each license on its own: it does not wait on the membership."
                    : "They also asked for Rx approval, and the license is decided. The membership still needs your decision."}
                  {item.rxHistory
                    ? ` ${rxOrders(item.rxHistory, today)}.`
                    : ""}
                </p>
              </div>
              {requested.length > 0 ? (
                <ul className="space-y-4">
                  {requested.map((license) => (
                    <li key={license.state}>
                      <RxReview
                        clientId={item.clientId}
                        clientName={item.clientName}
                        license={license}
                        membershipStatus="pending"
                        collapseHistory
                        onResolved={onLicense}
                      />
                    </li>
                  ))}
                </ul>
              ) : null}
              {decided.length > 0 ? (
                <ul
                  aria-label="Decided licenses"
                  className={`space-y-1.5 ${requested.length > 0 ? "border-t border-border pt-3" : ""}`}
                >
                  {decided.map((license) => (
                    <DecidedLicense key={license.state} license={license} />
                  ))}
                </ul>
              ) : null}
            </section>
          ) : null
        }
      />
      <DeclineMembershipDialog
        dialogRef={declineDialog}
        clientName={item.clientName}
        closes={requested.map((license) => license.state)}
        busy={command.busy}
        notice={command.notice}
        onConfirm={onDecline}
      />
      {dup?.canMerge && mergeOpen ? (
        <MergeDuplicateDialog
          pendingClientId={item.clientId}
          targetClientId={dup._id}
          pendingName={item.clientName}
          targetName={dup.name}
          busy={command.busy}
          notice={command.notice}
          onClearNotice={() => command.setNotice(null)}
          onConfirm={onMerge}
          onClose={() => {
            setMergeOpen(false);
            mergeTrigger.current?.focus();
          }}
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
  announce,
}: {
  item: Extract<Item, { kind: "rx_request" }>;
  announce: Announce;
}) {
  const today = useToday();
  const membership = MEMBERSHIP_BADGE[item.membershipStatus ?? "none"];
  const isRenewal = item.request === "renewal";
  return (
    <Card
      item={item}
      badges={
        <>
          <Badge tone="info">Rx request</Badge>
          {isRenewal ? <Badge tone="caution">Renewal</Badge> : null}
          <Badge tone={membership.tone}>{membership.label}</Badge>
        </>
      }
      details={
        item.rxHistory || item.otherLicenses.length > 0 ? (
          <>
            {item.rxHistory ? (
              <p className="tabular-nums text-ink-secondary">
                {rxOrders(item.rxHistory, today)}
              </p>
            ) : null}
            {item.otherLicenses.length > 0 ? (
              <ul aria-label="Other states on file" className="mt-1.5 space-y-1.5">
                {item.otherLicenses.map((license) => (
                  <DecidedLicense key={license.state} license={license} />
                ))}
              </ul>
            ) : null}
          </>
        ) : null
      }
      actions={null}
      anchor={rxRequestAnchor(item.clientId, item.license.state)}
      extra={
        <RxReview
          clientId={item.clientId}
          clientName={item.clientName}
          license={item.license}
          membershipStatus={item.membershipStatus}
          collapseHistory
          onResolved={(text) =>
            announce({ tone: "ok", text }, { removedKey: itemKey(item) })
          }
        />
      }
    />
  );
}

function JoinRequestCard({
  item,
  announce,
}: {
  item: Extract<Item, { kind: "join_request" }>;
  announce: Announce;
}) {
  const command = useCommand();
  const person = item.contact?.name ?? item.email;

  async function onApprove() {
    const outcome = await command.run("client.approveUser", {
      clientId: item.clientId,
      email: item.email,
    });
    if (outcome.ok) {
      announce(
        {
          tone: "ok",
          text: `Approved ${person} to join ${item.clientName}.`,
        },
        { removedKey: itemKey(item) },
      );
    }
  }

  async function onDecline() {
    const outcome = await command.run("client.declineUser", {
      clientId: item.clientId,
      email: item.email,
    });
    if (outcome.ok) {
      announce(
        {
          tone: "ok",
          text: `Declined ${person} from ${item.clientName}.`,
        },
        { removedKey: itemKey(item) },
      );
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
            className={primaryButton}
            disabled={command.busy}
            onClick={() => void onApprove()}
          >
            Approve
          </button>
          <button
            type="button"
            className={secondaryButton}
            disabled={command.busy}
            onClick={() => void onDecline()}
          >
            Decline
          </button>
        </>
      }
    />
  );
}

function PricingCard({
  item,
  announce,
}: {
  item: Extract<Item, { kind: "pricing" }>;
  announce: Announce;
}) {
  const command = useCommand();
  const membershipPending = item.membershipStatus === "pending";

  async function onApproveMembership() {
    const outcome = await command.run("client.decideMembership", {
      clientId: item.clientId,
      decision: "approve",
    });
    if (outcome.ok) {
      announce({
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
      announce(
        {
          tone: "ok",
          text: `Marked ${item.clientName}'s price request priced.`,
        },
        { removedKey: itemKey(item) },
      );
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
          <button
            type="button"
            className={primaryButton}
            disabled={command.busy || item.priced < item.products}
            onClick={() => void onMarkPriced()}
          >
            Mark priced
          </button>
          <Link
            href={`/clients/${item.clientId}?tab=prices&edit=${PRICE_REQUEST_EDIT}#client-history`}
            className={secondaryButton}
          >
            Set prices
          </Link>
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
        </>
      }
    />
  );
}
