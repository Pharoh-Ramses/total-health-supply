"use client";

import { useAction, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";

import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import {
  LICENSE_DOCUMENT_MAX_BYTES,
  LICENSE_DOCUMENT_TYPES,
  businessDay,
  type LicenseDocument,
  type LicenseReview,
  type RxStanding,
  type StaffLicense,
} from "@ths/backend/licenses";

import { useStaffName } from "@/components/staff-directory";
import {
  Badge,
  Field,
  NoticeLine,
  dangerButton,
  inputClass,
  linkClass,
  primaryButton,
  secondaryButton,
  textareaClass,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import {
  calendarDay,
  declinedRenewalText,
  eventDay,
  fileSize,
  hasPendingRenewal,
  historyDiffersFromCurrent,
  isExpired,
  isMembershipClosure,
  prepareHistoryRows,
  reviewText,
  rxBadges,
  shownLicense,
  type MembershipStatus,
} from "@/lib/rx-approval";
import { US_STATES } from "@/lib/us-states";

/** Today on the business calendar, fixed when the component mounts. */
export function useToday(): string {
  const [today] = useState(() => businessDay(Date.now()));
  return today;
}

export function RxBadges({
  rx,
  today,
  membershipStatus,
}: {
  rx: RxStanding;
  today: string;
  membershipStatus: MembershipStatus;
}) {
  return rxBadges(rx, today, membershipStatus).map((badge) => (
    <Badge
      key={badge.label}
      tone={badge.tone}
      title={badge.title}
      ariaLabel={badge.ariaLabel}
    >
      {badge.label}
    </Badge>
  ));
}

const quietDanger =
  "inline-flex h-11 items-center rounded-md border border-border bg-bg px-4 font-display text-sm font-medium text-ink-secondary hover:bg-surface-raised hover:text-danger disabled:opacity-60 sm:h-10";

const compactButton =
  "inline-flex min-h-11 items-center rounded-md border border-border bg-bg px-3 font-display text-xs font-medium text-ink hover:bg-surface disabled:opacity-60 sm:min-h-8";

const updateButton =
  "inline-flex h-11 shrink-0 items-center rounded-md border border-warning-ink/30 bg-bg px-3 font-display text-xs font-medium text-ink hover:bg-surface sm:h-9";

const REASON_MAX = 500;

type Status = LicenseReview["status"];

const STATUS_BADGE: Record<
  Status,
  { label: string; tone: "positive" | "caution" | "neutral" | "critical" }
> = {
  requested: { label: "Waiting on review", tone: "caution" },
  verified: { label: "Verified", tone: "positive" },
  declined: { label: "Declined", tone: "neutral" },
  revoked: { label: "Revoked", tone: "critical" },
};

/** A license's status badge, showing expired verifications and membership closures clearly. */
export function licenseBadge(review: LicenseReview, today: string) {
  if (isExpired(review, today)) {
    return { label: "Expired", tone: "caution" as const };
  }
  if (isMembershipClosure(review)) {
    return { label: "Closed", tone: "neutral" as const };
  }
  return STATUS_BADGE[review.status];
}

type Action =
  | "verify"
  | "renew"
  | "decline"
  | "revoke"
  | "verify_renewal"
  | "decline_renewal";

/** What a finished action reports. `membershipStatus` changes what an approval means. */
type Outcome = {
  clientName: string;
  state: string;
  expiresOn: string;
  currentExpiresOn?: string;
  membershipStatus: MembershipStatus;
};

/** What staff can do to a license, accounting for a pending renewal. */
export function actionsFor(license: StaffLicense): Action[] {
  if (license.review.status === "verified" && hasPendingRenewal(license)) {
    return ["verify_renewal", "decline_renewal", "revoke"];
  }
  switch (license.review.status) {
    case "requested":
      return ["verify", "decline"];
    case "verified":
      return ["renew", "revoke"];
    case "declined":
    case "revoked":
      return [];
  }
}

/** Helper text under the decline-renewal form, branching when the prior approval already expired or membership is pending. */
export function declineRenewalEffect(
  state: string,
  currentExpiresOn: string | undefined,
  today: string | undefined,
  membershipStatus: MembershipStatus = "approved",
): string {
  if (currentExpiresOn && today) {
    const formatted = calendarDay(currentExpiresOn, today);
    if (currentExpiresOn < today) {
      return membershipStatus === "pending"
        ? `Their earlier ${state} license expired ${formatted}. Declining emails the practice so they can send a new license.`
        : `Their ${state} approval expired ${formatted}. Declining emails the practice so they can send a new license.`;
    }
    if (membershipStatus === "pending") {
      return `Emails the practice the reason. Their ${state} license stays verified until ${formatted}; Rx starts once you approve the membership.`;
    }
    return `Emails the practice the reason. Their current ${state} approval continues until ${formatted}.`;
  }
  return "Emails the practice the reason. Their current approval continues until it expires.";
}

/** Result banner after declining a renewal, branching when the prior approval already expired or membership is pending. */
export function declineRenewalDone({
  clientName,
  state,
  currentExpiresOn,
  membershipStatus = "approved",
  today = businessDay(Date.now()),
}: {
  clientName: string;
  state: string;
  currentExpiresOn?: string;
  membershipStatus?: MembershipStatus;
  today?: string;
}): string {
  if (currentExpiresOn) {
    const formatted = calendarDay(currentExpiresOn, today);
    if (currentExpiresOn < today) {
      return membershipStatus === "pending"
        ? `Declined ${clientName}'s ${state} renewal. Their earlier ${state} license expired ${formatted}. They were emailed the reason.`
        : `Declined ${clientName}'s ${state} renewal. Their prior approval expired ${formatted}. They were emailed the reason.`;
    }
    if (membershipStatus === "pending") {
      return `Declined ${clientName}'s ${state} renewal. Their ${state} license stays verified until ${formatted} while membership is pending. They were emailed the reason.`;
    }
    return `Declined ${clientName}'s ${state} renewal. Their current approval continues until ${formatted}. They were emailed the reason.`;
  }
  return `Declined ${clientName}'s ${state} renewal. They were emailed the reason.`;
}

/** "Ana Ruiz is Rx approved for TX until Dec 31, 2027. They were emailed.", or what that waits on. */
export function approvedText({
  clientName,
  state,
  expiresOn,
  membershipStatus,
}: Outcome): string {
  const until = calendarDay(expiresOn, businessDay(Date.now()));
  if (membershipStatus === "pending") {
    return `Verified the ${state} license through ${until}. Rx starts once you approve ${clientName}'s membership.`;
  }
  if (membershipStatus !== "approved") {
    return `Verified ${clientName}'s ${state} license until ${until}. Rx requires an approved membership.`;
  }
  return `${clientName} is Rx approved for ${state} until ${until}. They were emailed.`;
}

/** What verifying does, said under the form. `state` is empty until staff pick one. */
function verifyEffect(state: string, membershipStatus: MembershipStatus): string {
  const target = state === "" ? "the license" : `the ${state} license`;
  if (membershipStatus === "pending") {
    return `Verifies ${target} and emails the practice. Rx starts once you approve the membership.`;
  }
  if (membershipStatus !== "approved") {
    return `Verifies ${target} and emails the practice. Rx requires an approved membership.`;
  }
  return `Approves Rx for ${state === "" ? "the state you choose" : state} and emails the practice.`;
}

const ACTIONS: Record<
  Action,
  {
    open: (expired: boolean) => string;
    openClass: (expired: boolean) => string;
    form: "expiry" | "renewal_expiry" | "reason";
    submit: (state: string, expired: boolean) => string;
    effect: (
      state: string,
      membershipStatus: MembershipStatus,
      currentExpiresOn?: string,
      today?: string,
      pendingRenewalNumber?: string,
    ) => string;
    done: (outcome: Outcome) => string;
  }
> = {
  verify: {
    open: () => "Verify license…",
    openClass: () => primaryButton,
    form: "expiry",
    submit: (state) => `Verify ${state} license`,
    effect: verifyEffect,
    done: approvedText,
  },
  renew: {
    open: (expired) => (expired ? "Renew license…" : "Update expiry…"),
    // An expired license has one next step, so it leads the row.
    openClass: (expired) => (expired ? primaryButton : secondaryButton),
    form: "expiry",
    submit: (state, expired) =>
      expired ? `Renew ${state} license` : "Save expiry",
    effect: () => "Emails the practice the new date.",
    done: ({ state, expiresOn }) =>
      `The ${state} license is valid through ${calendarDay(expiresOn, businessDay(Date.now()))}. The practice was emailed.`,
  },
  decline: {
    open: () => "Decline license…",
    openClass: () => secondaryButton,
    form: "reason",
    submit: () => "Decline license",
    effect: () => "Emails the practice the reason.",
    done: ({ clientName, state }) =>
      `Declined ${clientName}'s ${state} license. They were emailed the reason.`,
  },
  revoke: {
    open: () => "Revoke Rx approval…",
    openClass: () => quietDanger,
    form: "reason",
    submit: (state) => `Revoke ${state} Rx approval`,
    effect: (state, _membershipStatus, _currentExpiresOn, _today, pendingRenewalNumber) =>
      pendingRenewalNumber
        ? `Ends Rx approval for ${state} at once, closes the waiting renewal (${pendingRenewalNumber}) in history, and emails the practice the reason.`
        : `Ends Rx approval for ${state} at once and emails the practice the reason.`,
    done: ({ clientName, state }) =>
      `Revoked ${clientName}'s Rx approval for ${state}. They were emailed the reason.`,
  },
  verify_renewal: {
    open: () => "Verify renewal…",
    openClass: () => primaryButton,
    form: "renewal_expiry",
    submit: (state) => `Verify ${state} renewal`,
    effect: (state, membershipStatus, currentExpiresOn, today) =>
      membershipStatus === "pending"
        ? `Verifies the renewed ${state} license and emails the practice. Rx starts once you approve the membership.`
        : currentExpiresOn && today && currentExpiresOn < today
          ? `Replaces the expired ${state} license with the renewed license and emails the practice the new expiry.`
          : `Replaces the current ${state} approval with the renewed license and emails the practice the new expiry.`,
    done: ({ clientName, state, expiresOn, membershipStatus }) => {
      const until = calendarDay(expiresOn, businessDay(Date.now()));
      if (membershipStatus === "pending") {
        return `Verified ${clientName}'s renewed ${state} license through ${until}. Rx starts once you approve the membership.`;
      }
      if (membershipStatus !== "approved") {
        return `Verified ${clientName}'s renewed ${state} license through ${until}. Rx requires an approved membership.`;
      }
      return `Verified ${clientName}'s renewed ${state} license through ${until}. They were emailed.`;
    },
  },
  decline_renewal: {
    open: () => "Decline renewal…",
    openClass: () => secondaryButton,
    form: "reason",
    submit: () => "Decline renewal",
    effect: (state, membershipStatus, currentExpiresOn, today) =>
      declineRenewalEffect(state, currentExpiresOn, today, membershipStatus),
    done: ({ clientName, state, currentExpiresOn, membershipStatus }) =>
      declineRenewalDone({
        clientName,
        state,
        currentExpiresOn,
        membershipStatus,
      }),
  },
};

function ExpiryFields({ today, focus }: { today: string; focus: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <Field label="Valid through" hint="The expiry the state board lists.">
        <input
          type="date"
          name="expiresOn"
          required
          min={today}
          // Opened by a click, so the date is what staff type next.
          autoFocus={focus}
          className={inputClass}
        />
      </Field>
      <Field label="Where you checked it" hint="Optional, kept with the review.">
        <input
          name="note"
          maxLength={500}
          autoComplete="off"
          placeholder="State board license lookup"
          className={inputClass}
        />
      </Field>
    </div>
  );
}

function RenewalExpiryFields({
  today,
  number,
  onNumberChange,
}: {
  today: string;
  number: string;
  onNumberChange: (value: string) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-[11rem_minmax(0,12rem)_minmax(0,1fr)]">
      <Field label="Valid through" hint="The new expiry the state board lists.">
        <input
          type="date"
          name="expiresOn"
          required
          min={today}
          autoFocus
          className={inputClass}
        />
      </Field>
      <Field label="License number" hint="Correct if mistyped.">
        <input
          name="number"
          required
          maxLength={64}
          autoComplete="off"
          value={number}
          onChange={(event) => onNumberChange(event.target.value)}
          className={`${inputClass} tabular-nums`}
        />
      </Field>
      <Field label="Where you checked it" hint="Optional, kept with the review.">
        <input
          name="note"
          maxLength={500}
          autoComplete="off"
          placeholder="State board license lookup"
          className={inputClass}
        />
      </Field>
    </div>
  );
}

/**
 * Hands focus back to the button that opened an inline form once the form
 * closes, since that button only renders while the form is closed.
 */
function useOpener<K extends string>(
  open: K | null,
  fallback?: RefObject<HTMLElement | null>,
) {
  const buttons = useRef<Partial<Record<K, HTMLButtonElement | null>>>({});
  const restore = useRef<K | null>(null);
  useEffect(() => {
    if (open !== null || restore.current === null) return;
    const opener = buttons.current[restore.current];
    restore.current = null;
    (opener ?? fallback?.current)?.focus();
  }, [open, fallback]);
  return {
    ref: (key: K) => (button: HTMLButtonElement | null) => {
      buttons.current[key] = button;
    },
    returnTo: (key: K) => {
      restore.current = key;
    },
  };
}

/**
 * One state's license with its pending renewal, review history, and allowed
 * actions, done in place. Each card binds to the revision it first showed: if
 * someone else changes the license while the card is open, decisions wait
 * until staff press "Show the update".
 */
export function RxReview({
  clientId,
  clientName,
  license,
  membershipStatus,
  collapseHistory = false,
  ownRevision = null,
  onResolved,
}: {
  clientId: Id<"clients">;
  clientName: string;
  license: StaffLicense;
  membershipStatus: MembershipStatus;
  /** In queue cards, collapse Earlier reviews behind `<details>` unless a past credential differs from current. */
  collapseHistory?: boolean;
  /** Revision last written by a sibling control on the same page (e.g. AddLicense). */
  ownRevision?: number | null;
  onResolved: (text: string) => void;
}) {
  const today = useToday();
  const nameOf = useStaffName();
  const command = useCommand();
  const headingRef = useRef<HTMLParagraphElement>(null);
  const [seen, setSeen] = useState(license);
  const [localOwnRevision, setLocalOwnRevision] = useState<number | null>(null);
  const [open, setOpen] = useState<{
    action: Action;
    reviewedAt: number;
  } | null>(null);
  const [reason, setReason] = useState("");
  const [renewalNumber, setRenewalNumber] = useState("");
  const [renewalNumberEdited, setRenewalNumberEdited] = useState(false);
  const [historyOpenOverride, setHistoryOpenOverride] = useState<{
    revision: number;
    open: boolean;
  } | null>(null);
  const opener = useOpener(open?.action ?? null, headingRef);

  const matchedOwnRevision =
    localOwnRevision === license.revision
      ? localOwnRevision
      : ownRevision === license.revision
        ? ownRevision
        : localOwnRevision;
  const { license: shown, changed } = shownLicense(
    license,
    seen,
    matchedOwnRevision,
  );
  if (
    !changed &&
    (seen.revision !== license.revision || seen.state !== license.state)
  ) {
    setSeen(license);
  }
  const staleBanner = changed && !command.busy;

  const { state, review } = shown;
  const expired = isExpired(review, today);
  const badge = licenseBadge(review, today);
  const pendingRenewal = hasPendingRenewal(shown) ? shown.renewal : null;
  const declinedRenewal = shown.renewal?.declined ? shown.renewal : null;
  const historyRows = prepareHistoryRows(shown);
  const historyDiffers = historyDiffersFromCurrent(shown);
  const historyOpen =
    historyOpenOverride?.revision === shown.revision
      ? historyOpenOverride.open
      : historyDiffers;
  const availableActions = actionsFor(shown);
  const currentExpiresOn =
    review.status === "verified" ? review.expiresOn : undefined;

  function showUpdate() {
    command.setNotice(null);
    const nextActions = actionsFor(license);
    if (open && nextActions.includes(open.action)) {
      setOpen({ action: open.action, reviewedAt: license.revision });
      if (
        open.action === "verify_renewal" &&
        !renewalNumberEdited &&
        license.renewal
      ) {
        setRenewalNumber(license.renewal.number);
      }
    } else {
      setOpen(null);
    }
    setSeen(license);
    requestAnimationFrame(() => headingRef.current?.focus());
  }

  function start(action: Action) {
    command.setNotice(null);
    setReason("");
    setRenewalNumber(pendingRenewal?.number ?? "");
    setRenewalNumberEdited(false);
    setOpen({ action, reviewedAt: shown.revision });
  }

  function cancel() {
    if (!open || command.busy) return;
    opener.returnTo(open.action);
    setOpen(null);
  }

  function onKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    cancel();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!open || staleBanner) return;
    const { action, reviewedAt } = open;
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const done = ACTIONS[action].done({
      clientName,
      state,
      expiresOn: text("expiresOn"),
      currentExpiresOn,
      membershipStatus,
    });
    const outcome =
      action === "verify" || action === "renew"
        ? await command.run("client.license.verify", {
            clientId,
            state,
            number: shown.number,
            expiresOn: text("expiresOn"),
            ...(text("note") ? { note: text("note") } : {}),
            reviewedAt,
          })
        : action === "verify_renewal"
          ? await command.run("client.license.verifyRenewal", {
              clientId,
              state,
              expiresOn: text("expiresOn"),
              ...(text("number") ? { number: text("number") } : {}),
              ...(text("note") ? { note: text("note") } : {}),
              reviewedAt,
            })
          : action === "decline_renewal"
            ? await command.run("client.license.declineRenewal", {
                clientId,
                state,
                reason: reason.trim(),
                reviewedAt,
              })
            : await command.run(
                action === "decline"
                  ? "client.license.decline"
                  : "client.license.revoke",
                { clientId, state, reason: reason.trim(), reviewedAt },
              );
    if (!outcome.ok) {
      if (outcome.code === "license_changed" && license.revision !== seen.revision) {
        // Keep the staff draft open and let Show the update rebind reviewedAt cleanly (or close if action no longer applies).
        if (!actionsFor(license).includes(action)) {
          opener.returnTo(action);
          setOpen(null);
          setSeen(license);
        }
      }
      return;
    }
    setLocalOwnRevision(outcome.result?.revision ?? null);
    setOpen(null);
    onResolved(done);
  }

  const action = open ? ACTIONS[open.action] : null;
  const historyList = (
    <ul className="mt-1 divide-y divide-border/60 text-xs tabular-nums text-ink-secondary">
      {historyRows.map(({ record, showCredential, showDocument }, index) => {
        const credential = showCredential
          ? [
              record.number ? `License ${record.number}` : null,
              record.practitioner,
            ]
              .filter(Boolean)
              .join(" · ")
          : "";
        return (
          <li
            key={`${record.review.status}:${record.review.at}:${index}`}
            className="flex flex-col gap-2 py-2 first:pt-0.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3"
          >
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="[overflow-wrap:anywhere]">
                {reviewText(record.review, nameOf, today)}
              </p>
              {credential ? (
                <p className="text-muted [overflow-wrap:anywhere]">
                  {credential}
                </p>
              ) : null}
            </div>
            {showDocument && record.document ? (
              <div className="min-w-0 sm:max-w-52 sm:shrink-0">
                <ViewDocument
                  key={record.document.key}
                  clientId={clientId}
                  state={state}
                  document={record.document}
                  context={`for earlier ${state} review #${index + 1} (${record.number ?? state}, ${eventDay(record.review.at, today)}, ${record.document.name})`}
                  compact
                />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="font-display text-sm">
      <div role="status" aria-live="polite">
        {staleBanner ? (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md bg-warning-bg px-3 py-2 text-warning-ink">
            <p className="min-w-0">
              This license changed since you opened it. Review the update before
              deciding.
            </p>
            <button type="button" className={updateButton} onClick={showUpdate}>
              Show the update
            </button>
          </div>
        ) : null}
      </div>

      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-6">
          <div className="min-w-0 space-y-1">
            <p
              ref={headingRef}
              tabIndex={-1}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary/50"
            >
              <span className="font-semibold">{state}</span>
              <span className="tabular-nums [overflow-wrap:anywhere]">
                License {shown.number}
              </span>
              <Badge tone={badge.tone}>{badge.label}</Badge>
            </p>
            <p className="text-ink-secondary">
              {shown.practitioner
                ? `Practitioner: ${shown.practitioner}`
                : "No practitioner named"}
            </p>
            <p className="text-xs tabular-nums text-muted">
              {reviewText(review, nameOf, today)}
            </p>
          </div>
          {shown.document ? (
            <ViewDocument
              key={shown.document.key}
              clientId={clientId}
              state={state}
              document={shown.document}
              context={`for ${state} license ${shown.number}`}
            />
          ) : (
            <p className="text-xs text-muted sm:pt-3 sm:text-right">
              No document
            </p>
          )}
        </div>

        {pendingRenewal ? (
          <div className="grid gap-3 rounded-md border border-border bg-surface p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-6 sm:p-4">
            <div className="min-w-0 space-y-1">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-ink">
                <Badge tone="caution">Renewal</Badge>
                <span className="font-medium tabular-nums [overflow-wrap:anywhere]">
                  License {pendingRenewal.number}
                </span>
              </p>
              <p className="text-ink-secondary">
                Practitioner: {pendingRenewal.practitioner}
              </p>
              <p className="text-xs tabular-nums text-muted">
                Renewal sent {eventDay(pendingRenewal.at, today)} by{" "}
                {pendingRenewal.by}
              </p>
            </div>
            {pendingRenewal.document ? (
              <ViewDocument
                key={pendingRenewal.document.key}
                clientId={clientId}
                state={state}
                document={pendingRenewal.document}
                context={`for ${state} renewal ${pendingRenewal.number}`}
              />
            ) : (
              <p className="text-xs text-muted sm:pt-3 sm:text-right">
                No document
              </p>
            )}
          </div>
        ) : null}

        {declinedRenewal?.declined ? (
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-md bg-surface px-3 py-2.5 text-xs text-ink-secondary">
            <div className="min-w-0 space-y-0.5">
              <p
                className={`font-medium [overflow-wrap:anywhere] ${
                  declinedRenewal.declined.cause === "membership"
                    ? "text-ink-secondary"
                    : "text-ink"
                }`}
              >
                {declinedRenewalText(declinedRenewal.declined, nameOf, today)}
              </p>
              <p className="tabular-nums text-muted [overflow-wrap:anywhere]">
                Sent {eventDay(declinedRenewal.at, today)} by{" "}
                {declinedRenewal.by} · License {declinedRenewal.number} ·{" "}
                {declinedRenewal.practitioner}
              </p>
            </div>
            {declinedRenewal.document ? (
              <ViewDocument
                key={declinedRenewal.document.key}
                clientId={clientId}
                state={state}
                document={declinedRenewal.document}
                context={`for ${declinedRenewal.declined.cause === "membership" ? "closed" : "declined"} ${state} renewal ${declinedRenewal.number}`}
                compact
              />
            ) : null}
          </div>
        ) : null}

        {open === null && availableActions.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {availableActions.map((id) => (
              <button
                key={id}
                ref={opener.ref(id)}
                type="button"
                className={ACTIONS[id].openClass(expired)}
                disabled={command.busy || staleBanner}
                onClick={() => start(id)}
              >
                {ACTIONS[id].open(expired)}
              </button>
            ))}
          </div>
        ) : null}

        {open && action ? (
          <form
            onSubmit={onSubmit}
            onKeyDown={onKeyDown}
            aria-label={action.submit(state, expired)}
            className="space-y-3 rounded-md bg-surface p-3 sm:p-4"
          >
            {action.form === "expiry" ? (
              <ExpiryFields today={today} focus />
            ) : action.form === "renewal_expiry" && pendingRenewal ? (
              <RenewalExpiryFields
                today={today}
                number={renewalNumber}
                onNumberChange={(value) => {
                  setRenewalNumber(value);
                  setRenewalNumberEdited(true);
                }}
              />
            ) : (
              <Field
                label="Reason, emailed to the practice"
                hint={`${reason.length}/${REASON_MAX}`}
              >
                <textarea
                  name="reason"
                  required
                  maxLength={REASON_MAX}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  // Opened by a click, so the reason is what staff type next.
                  autoFocus
                  className={`${textareaClass} min-h-20`}
                  placeholder={
                    open.action === "decline"
                      ? "The number is not on the state board, the name does not match…"
                      : open.action === "decline_renewal"
                        ? "The renewed expiry is not on the state board yet, the file is unreadable…"
                        : "The board lists the license as suspended…"
                  }
                />
              </Field>
            )}
            <p className="text-xs text-muted">
              {action.effect(
                state,
                membershipStatus,
                currentExpiresOn,
                today,
                pendingRenewal?.number,
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className={
                  action.form === "reason" ? dangerButton : primaryButton
                }
                disabled={command.busy || staleBanner}
              >
                {command.busy ? "Saving…" : action.submit(state, expired)}
              </button>
              <button
                type="button"
                className={secondaryButton}
                disabled={command.busy}
                onClick={cancel}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : null}

      </div>

      <div aria-live="polite">
        {command.notice ? (
          <div className="mt-3">
            <NoticeLine notice={command.notice} />
          </div>
        ) : null}
      </div>

      {historyRows.length > 0 ? (
        <div className="mt-3">
          {collapseHistory ? (
            <details
              open={historyOpen}
              onToggle={(event) =>
                setHistoryOpenOverride({
                  revision: shown.revision,
                  open: event.currentTarget.open,
                })
              }
              className="group"
            >
              <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-sm text-xs font-medium text-muted hover:text-ink sm:min-h-7 [&::-webkit-details-marker]:hidden">
                <svg
                  viewBox="0 0 16 16"
                  className="size-3.5 shrink-0 transition-transform group-open:rotate-90"
                  aria-hidden="true"
                >
                  <path
                    d="M6 4l4 4-4 4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                Earlier reviews ({historyRows.length})
              </summary>
              {historyList}
            </details>
          ) : (
            <div>
              <h4 className="text-xs text-muted">Earlier reviews</h4>
              {historyList}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

const VIEW_PROBLEM = {
  changed:
    "This document changed since you opened it. Show the update or reload to view the latest file.",
  unavailable:
    "Document storage is not set up on this deployment, so the file can't be opened.",
} as const;

/**
 * Asks for a five-minute link on click for the exact file key shown. The tab
 * opens inside the click, so pop-up blockers allow it, and moves to the file
 * once the link arrives.
 */
export function ViewDocument({
  clientId,
  state,
  document,
  context,
  compact = false,
  align = "end",
}: {
  clientId: Id<"clients">;
  state: string;
  document: NonNullable<StaffLicense["document"]>;
  /** Distinct accessible context appended to "View document" (e.g. "for TX license TX-1"). */
  context: string;
  compact?: boolean;
  /** Desktop alignment for compact views; defaults to end (right) for side-by-side rows. */
  align?: "start" | "end";
}) {
  const viewUrl = useAction(api.licenseDocuments.viewUrl);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ReactNode>(null);

  async function onView() {
    setProblem(null);
    const tab = window.open("", "_blank");
    if (tab) {
      tab.opener = null;
      tab.document.title = document.name;
      tab.document.body.textContent = "Opening the license document…";
    }
    setBusy(true);
    try {
      const view = await viewUrl({ clientId, state, key: document.key });
      if (view.kind !== "ready") {
        tab?.close();
        setProblem(VIEW_PROBLEM[view.kind]);
      } else if (tab) {
        tab.location.replace(view.url);
      } else {
        setProblem(
          <>
            The browser blocked the new tab.{" "}
            <a
              href={view.url}
              target="_blank"
              rel="noopener noreferrer"
              className={linkClass}
            >
              Open the document
            </a>{" "}
            within 5 minutes.
          </>,
        );
      }
    } catch {
      tab?.close();
      setProblem("The document did not open. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={
        compact
          ? `flex min-w-0 max-w-full flex-col items-start gap-1 ${align === "start" ? "" : "sm:items-end"}`
          : "flex min-w-0 max-w-full flex-col items-start gap-1 sm:max-w-64 sm:items-end"
      }
    >
      <button
        type="button"
        className={compact ? compactButton : secondaryButton}
        disabled={busy}
        onClick={() => void onView()}
      >
        {busy ? "Opening…" : "View document"}
        <span className="sr-only"> {context}</span>
      </button>
      <p
        className="max-w-full truncate text-xs text-muted"
        title={document.name}
      >
        {document.name} · {fileSize(document.size)}
      </p>
      {problem ? (
        <p
          role="alert"
          className={`text-xs font-medium text-danger ${compact && align === "start" ? "" : "sm:text-right"}`}
        >
          {problem}
        </p>
      ) : null}
    </div>
  );
}

const DOCUMENT_TYPES: readonly string[] = LICENSE_DOCUMENT_TYPES;

function documentProblem(file: File): string | null {
  if (!DOCUMENT_TYPES.includes(file.type))
    return "Choose a PDF, JPG, PNG, or WebP file.";
  if (file.size === 0) return "That file is empty. Choose another.";
  if (file.size > LICENSE_DOCUMENT_MAX_BYTES)
    return "That file is over 10 MB. Choose a smaller file.";
  return null;
}

type Upload =
  | { ok: true; document: LicenseDocument }
  | { ok: false; message: string };

function convexMessage(error: unknown): string | null {
  if (!(error instanceof ConvexError)) return null;
  const message: unknown = (error.data as { message?: unknown } | null)
    ?.message;
  return typeof message === "string" ? message : null;
}

function FileIcon({ name }: { name: "upload" | "file" }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className="size-5 shrink-0 text-primary"
      aria-hidden="true"
    >
      {name === "upload" ? (
        <path
          d="M10 13V4m0 0L6.5 7.5M10 4l3.5 3.5M4 13v1.5A1.5 1.5 0 005.5 16h9a1.5 1.5 0 001.5-1.5V13"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M11.5 3H6.5A1.5 1.5 0 005 4.5v11A1.5 1.5 0 006.5 17h7a1.5 1.5 0 001.5-1.5V6.5L11.5 3zm0 0v3.5H15"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

/**
 * The license file, picked or dropped, in the shop's drop-zone style. It
 * uploads when the license is added, so a cancelled form leaves no file behind.
 */
function DocumentPicker({
  file,
  busy,
  onFile,
}: {
  file: File | null;
  busy: boolean;
  onFile: (file: File | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const id = "add-license-document";

  function pick(picked: File | undefined) {
    if (input.current) input.current.value = "";
    if (!picked) return;
    const found = documentProblem(picked);
    setProblem(found);
    if (!found) onFile(picked);
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    if (!busy) pick(event.dataTransfer.files[0]);
  }

  return (
    <div className="font-display text-sm">
      <span className="mb-1 block text-ink-secondary">License document</span>
      {file ? (
        <div className="flex items-start gap-3 rounded-md border border-border bg-bg px-4 py-3">
          <FileIcon name="file" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-ink" title={file.name}>
              {file.name}
            </p>
            <p className="mt-0.5 text-xs text-ink-secondary">
              {fileSize(file.size)} · Uploads when you add the license
            </p>
          </div>
          <button
            type="button"
            className="-my-1 -mr-2 inline-flex h-11 shrink-0 items-center rounded-md px-3 font-medium text-primary hover:bg-surface disabled:opacity-60 sm:h-9"
            disabled={busy}
            onClick={() => {
              onFile(null);
              // The drop zone comes back in place of the file, so focus goes to its input.
              requestAnimationFrame(() => input.current?.focus());
            }}
          >
            Remove<span className="sr-only"> {file.name}</span>
          </button>
        </div>
      ) : null}
      <input
        ref={input}
        id={id}
        type="file"
        accept={LICENSE_DOCUMENT_TYPES.join(",")}
        disabled={busy}
        className="peer sr-only"
        aria-describedby={problem ? `${id}-hint ${id}-error` : `${id}-hint`}
        aria-invalid={problem ? true : undefined}
        onChange={(event) => pick(event.target.files?.[0])}
        hidden={file !== null}
      />
      {file ? null : (
        <label
          htmlFor={id}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={[
            "flex min-h-16 cursor-pointer items-center gap-3 rounded-md border border-dashed bg-bg px-4 py-3 text-ink-secondary transition-colors hover:border-primary hover:bg-primary-subtle/40 peer-focus-visible:border-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary/25",
            dragging
              ? "border-primary bg-primary-subtle/60"
              : problem
                ? "border-danger"
                : "border-border-input",
          ].join(" ")}
        >
          <FileIcon name="upload" />
          <span>
            <span className="font-medium text-primary">Choose a file</span>
            <span className="hidden sm:inline"> or drag it here</span>
          </span>
        </label>
      )}
      <p id={`${id}-hint`} className="mt-1.5 text-xs text-muted">
        Optional. PDF, JPG, PNG, or WebP, up to 10 MB. Only staff can open it.
      </p>
      {problem ? (
        <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-danger">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Staff add a license they collected by phone or email, which approves the
 * client for Rx in that state. Adding a state that has a license replaces it.
 * Records the state's revision when the form opens and whenever the state
 * changes, so another change is never overwritten unseen.
 */
export function AddLicense({
  clientId,
  clientName,
  licenses,
  initial,
  defaultOpen,
  membershipStatus,
  onResolved,
}: {
  clientId: Id<"clients">;
  clientName: string;
  licenses: readonly StaffLicense[];
  initial: { state: string; number: string };
  defaultOpen: boolean;
  membershipStatus: MembershipStatus;
  onResolved: (
    text: string,
    saved?: { state: string; revision: number | null },
  ) => void;
}) {
  const today = useToday();
  const command = useCommand();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState(defaultOpen);
  const [clicked, setClicked] = useState(false);
  const [code, setCode] = useState(initial.state);
  const [seenForState, setSeenForState] = useState<{
    state: string;
    license: StaffLicense | null;
  }>(() => ({
    state: initial.state,
    license: licenses.find((row) => row.state === initial.state) ?? null,
  }));
  const [ownRevision, setOwnRevision] = useState<number | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const opener = useOpener<"add">(open ? "add" : null);
  const uploaded = useRef<{ file: File; document: LicenseDocument } | null>(
    null,
  );
  const available = useQuery(api.licenseDocuments.available, {});
  const uploadUrl = useAction(api.licenseDocuments.staffUploadUrl);

  const liveForCode = licenses.find((row) => row.state === code) ?? null;
  const replacing = seenForState.state === code ? seenForState.license : null;
  const liveRevision = liveForCode?.revision ?? null;
  const seenRevision = replacing?.revision ?? null;
  const ownChange = liveRevision !== null && liveRevision === ownRevision;
  const changedWhileOpen =
    open &&
    code !== "" &&
    liveRevision !== seenRevision &&
    !ownChange &&
    !command.busy;
  if (open && code !== "" && liveRevision !== seenRevision && ownChange) {
    setSeenForState({ state: code, license: liveForCode });
  }

  const busy = command.busy || uploading;

  function openForm() {
    command.setNotice(null);
    setClicked(true);
    setSeenForState({
      state: code,
      license: licenses.find((row) => row.state === code) ?? null,
    });
    setOpen(true);
  }

  function onStateChange(nextState: string) {
    command.setNotice(null);
    setCode(nextState);
    setSeenForState({
      state: nextState,
      license: licenses.find((row) => row.state === nextState) ?? null,
    });
  }

  function showUpdate() {
    command.setNotice(null);
    setSeenForState({ state: code, license: liveForCode });
    requestAnimationFrame(() => titleRef.current?.focus());
  }

  function cancel() {
    if (busy) return;
    command.setNotice(null);
    opener.returnTo("add");
    setOpen(false);
  }

  /** Uploads once per picked file, so a refused save can be retried without a second copy. */
  async function upload(picked: File): Promise<Upload> {
    if (uploaded.current?.file === picked)
      return { ok: true, document: uploaded.current.document };
    try {
      const ticket = await uploadUrl({
        name: picked.name,
        contentType: picked.type,
        size: picked.size,
      });
      if (ticket.kind === "unavailable") {
        return {
          ok: false,
          message:
            "Document storage is not set up on this deployment. Remove the file to add the license without it.",
        };
      }
      const response = await fetch(ticket.url, {
        method: "PUT",
        headers: { "Content-Type": picked.type },
        body: picked,
      });
      if (!response.ok) {
        return {
          ok: false,
          message: `The document did not upload (error ${response.status}). Try again.`,
        };
      }
      const document = {
        key: ticket.key,
        name: picked.name,
        contentType: picked.type,
        size: picked.size,
      };
      uploaded.current = { file: picked, document };
      return { ok: true, document };
    } catch (error) {
      return {
        ok: false,
        message:
          convexMessage(error) ??
          "The document did not upload. Check the connection and try again.",
      };
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (changedWhileOpen) return;
    const element = event.currentTarget;
    const form = new FormData(element);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    let document: LicenseDocument | undefined;
    if (file) {
      command.setNotice(null);
      setUploading(true);
      const result = await upload(file);
      setUploading(false);
      if (!result.ok) {
        command.setNotice({ tone: "error", text: result.message });
        return;
      }
      document = result.document;
    }
    const expiresOn = text("expiresOn");
    const outcome = await command.run("client.license.verify", {
      clientId,
      state: code,
      number: text("number"),
      ...(text("practitioner") ? { practitioner: text("practitioner") } : {}),
      expiresOn,
      ...(text("note") ? { note: text("note") } : {}),
      ...(document ? { document } : {}),
      reviewedAt: seenRevision,
    });
    if (!outcome.ok) {
      if (outcome.code === "license_changed") {
        setSeenForState({ state: code, license: liveForCode });
      }
      return;
    }
    const savedState = code;
    const savedRevision = outcome.result?.revision ?? null;
    setOwnRevision(savedRevision);
    element.reset();
    setFile(null);
    uploaded.current = null;
    setCode(initial.state);
    setOpen(false);
    onResolved(
      `Added the ${savedState} license. ${approvedText({ clientName, state: savedState, expiresOn, membershipStatus })}`,
      { state: savedState, revision: savedRevision },
    );
  }

  return (
    <div className="space-y-3 rounded-b-lg border-t border-border bg-surface px-5 py-3 font-display text-sm">
      {open ? (
        <form
          onSubmit={onSubmit}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            cancel();
          }}
          aria-labelledby="add-license-title"
          className="space-y-4 pt-1"
        >
          <div>
            <h3
              id="add-license-title"
              ref={titleRef}
              tabIndex={-1}
              className="rounded-sm font-medium text-ink focus:outline-none focus:ring-2 focus:ring-primary/50"
            >
              Add license
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              For a license you collected by phone or email. Check it with the
              state board first.
            </p>
            <div role="status" aria-live="polite">
              {changedWhileOpen ? (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md bg-warning-bg px-3 py-2 text-warning-ink">
                  <p className="min-w-0">
                    This license changed since you opened it. Review the update
                    before deciding.
                  </p>
                  <button
                    type="button"
                    className={updateButton}
                    onClick={showUpdate}
                  >
                    Show the update
                  </button>
                </div>
              ) : null}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_minmax(0,1fr)]">
            <Field label="Issuing state">
              <select
                name="state"
                required
                value={code}
                onChange={(event) => onStateChange(event.target.value)}
                // Opened by a click, so the state is what staff pick next.
                autoFocus={clicked}
                className={inputClass}
              >
                {code === "" ? (
                  <option value="" disabled>
                    Choose a state
                  </option>
                ) : null}
                {US_STATES.map((state) => (
                  <option key={state.code} value={state.code}>
                    {state.name} ({state.code})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="License number">
              <input
                name="number"
                required
                maxLength={64}
                autoComplete="off"
                defaultValue={initial.number}
                className={`${inputClass} tabular-nums`}
              />
            </Field>
            <Field label="Practitioner" hint="Optional">
              <input
                name="practitioner"
                maxLength={120}
                autoComplete="off"
                className={inputClass}
              />
            </Field>
          </div>
          <ExpiryFields today={today} focus={false} />
          {available === false ? (
            <p className="text-xs text-muted">
              Document upload is not set up on this deployment, so the license
              is saved without a file.
            </p>
          ) : (
            <DocumentPicker
              file={file}
              busy={busy || available === undefined}
              onFile={(next) => {
                setFile(next);
                command.setNotice(null);
              }}
            />
          )}
          {replacing ? (
            <p
              role="note"
              className="rounded-md bg-warning-bg px-3 py-2 text-warning-ink"
            >
              This replaces the {code} license on file (number{" "}
              {replacing.number},{" "}
              {licenseBadge(replacing.review, today).label.toLowerCase()}).
            </p>
          ) : null}
          <p className="text-xs text-muted">
            {verifyEffect(code, membershipStatus)}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              className={primaryButton}
              disabled={busy || changedWhileOpen}
            >
              {uploading
                ? "Uploading document…"
                : command.busy
                  ? "Saving…"
                  : "Verify and add license"}
            </button>
            <button
              type="button"
              className={secondaryButton}
              disabled={busy}
              onClick={cancel}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-ink-secondary">
            Collected a license by phone or email?
          </p>
          <button
            ref={opener.ref("add")}
            type="button"
            className={secondaryButton}
            onClick={openForm}
          >
            Add license
          </button>
        </div>
      )}
      <NoticeLine notice={command.notice} />
    </div>
  );
}
