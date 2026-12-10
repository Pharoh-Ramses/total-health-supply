"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type RefObject } from "react";

import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import type {
  LicenseChoice,
  LicenseDisposition,
  StaffLicense,
} from "@ths/backend/licenses";

import {
  ViewDocument,
  licenseBadge,
  useToday,
} from "@/components/rx-review";
import { useStaffName } from "@/components/staff-directory";
import {
  Badge,
  Field,
  NoticeLine,
  dangerButton,
  primaryButton,
  secondaryButton,
  textareaClass,
  type Notice,
} from "@/components/ui";
import {
  calendarDay,
  hasPendingRenewal,
  isExpired,
  listed,
  reviewText,
  rxRequestHref,
} from "@/lib/rx-approval";

export const REFERRAL_LABELS = {
  search: "Search engine",
  social: "Social media",
  colleague: "A colleague",
  salesperson: "A THS salesperson",
  event: "An event",
  other: "Other",
} as const;

export type ReferralSource = keyof typeof REFERRAL_LABELS;

export function formatPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  const local =
    digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  return local.length === 10
    ? `(${local.slice(0, 3)}) ${local.slice(3, 6)}-${local.slice(6)}`
    : raw;
}

const DAY = 24 * 60 * 60 * 1000;

/** Calendar days on the viewer's clock, so a request from last night reads "1 day", not "today". */
export function waitingAge(at: number, now: number = Date.now()): string {
  const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(now) - midnight(at)) / DAY);
  const date = new Date(at).toLocaleDateString("en-US", {
    dateStyle: "medium",
  });
  if (days < 1) return `Arrived today · ${date}`;
  return `Waiting ${days} ${days === 1 ? "day" : "days"} · ${date}`;
}

/** "Declined Acme. Its TX Rx request closed with it." from a decline's `rxClosed`. */
export function declinedText(
  clientName: string,
  rxClosed: readonly string[],
  mode: "decline" | "revoke" = "decline",
): string {
  const done =
    mode === "revoke"
      ? `Revoked ${clientName}'s membership.`
      : `Declined ${clientName}.`;
  if (rxClosed.length === 0) return `${done} The practice was emailed.`;
  const requests = rxClosed.length === 1 ? "request" : "requests";
  return `${done} Its ${listed(rxClosed)} Rx ${requests} closed with it. The practice was emailed.`;
}

export type StaffDisposition = LicenseDisposition<StaffLicense>;

/** Whether the live link dispositions differ from the snapshot staff reviewed. */
export function dispositionsChanged(
  live: readonly StaffDisposition[],
  seen: readonly StaffDisposition[],
): boolean {
  if (live.length !== seen.length) return true;
  return live.some((item, index) => {
    const prev = seen[index];
    if (!prev || item.state !== prev.state || item.kind !== prev.kind) {
      return true;
    }
    if (item.kind === "moves" && prev.kind === "moves") {
      return item.moving.revision !== prev.moving.revision;
    }
    if (item.kind === "conflict" && prev.kind === "conflict") {
      return (
        item.pending.revision !== prev.pending.revision ||
        item.target.revision !== prev.target.revision
      );
    }
    return true;
  });
}

/** Builds the `licenseChoices` argument for `client.mergeIntoExisting` from the seen snapshot. */
export function buildLicenseChoices(
  dispositions: readonly StaffDisposition[],
  choices: Readonly<Record<string, "pending" | "target">>,
): LicenseChoice[] {
  return dispositions.flatMap((disposition) =>
    disposition.kind === "conflict"
      ? [
          {
            state: disposition.state,
            keep: choices[disposition.state] ?? disposition.suggested,
            pendingRevision: disposition.pending.revision,
            targetRevision: disposition.target.revision,
          },
        ]
      : [],
  );
}

export type BlockedConflictRenewal = {
  state: string;
  unselectedSide: "pending" | "target";
  unselectedClientId: string;
  href: string;
};

/**
 * Returns blocking details when the unselected side of a same-state conflict
 * holds an unanswered pending renewal, or null when linking is allowed.
 */
export function blockedConflictRenewal(
  conflict: Extract<StaffDisposition, { kind: "conflict" }>,
  choice: "pending" | "target",
  pendingClientId: string,
  targetClientId: string,
): BlockedConflictRenewal | null {
  const unselectedSide = choice === "target" ? "pending" : "target";
  const unselected =
    unselectedSide === "pending" ? conflict.pending : conflict.target;
  if (!hasPendingRenewal(unselected)) return null;
  const unselectedClientId =
    unselectedSide === "pending" ? pendingClientId : targetClientId;
  // Pending applications live on their client page / membership queue, not under show=rx_request (approved members only).
  const href =
    unselectedSide === "pending"
      ? `/clients/${pendingClientId}#rx-${conflict.state}`
      : rxRequestHref(targetClientId, conflict.state);
  return {
    state: conflict.state,
    unselectedSide,
    unselectedClientId,
    href,
  };
}

/** Every conflict whose current choice would drop an unanswered pending renewal. */
export function blockedConflictRenewals(
  dispositions: readonly StaffDisposition[],
  choices: Readonly<Record<string, "pending" | "target">>,
  pendingClientId: string,
  targetClientId: string,
): BlockedConflictRenewal[] {
  return dispositions.flatMap((disposition) => {
    if (disposition.kind !== "conflict") return [];
    const choice = choices[disposition.state] ?? disposition.suggested;
    const blocked = blockedConflictRenewal(
      disposition,
      choice,
      pendingClientId,
      targetClientId,
    );
    return blocked ? [blocked] : [];
  });
}

/** `closes` names the states whose open Rx requests the decline closes. */
export function DeclineMembershipDialog({
  dialogRef,
  clientName,
  mode = "decline",
  closes = [],
  busy,
  notice,
  onConfirm,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  clientName: string;
  mode?: "decline" | "revoke";
  closes?: readonly string[];
  busy: boolean;
  notice: Notice;
  onConfirm: (reason: string | undefined) => Promise<boolean>;
}) {
  const titleId = useId();
  const [reason, setReason] = useState("");
  const isRevoke = mode === "revoke";

  function close() {
    if (busy) return;
    setReason("");
    dialogRef.current?.close();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (busy) {
          event.preventDefault();
          return;
        }
        setReason("");
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-border bg-bg p-5 text-ink backdrop:bg-black/40"
    >
      <h2
        id={titleId}
        className="font-display text-lg font-semibold [text-wrap:balance]"
      >
        {isRevoke
          ? `Revoke ${clientName}'s membership?`
          : `Decline ${clientName}?`}
      </h2>
      <p className="mt-2 font-display text-sm text-ink-secondary">
        {isRevoke
          ? "This moves the practice to declined status and emails the practice contact."
          : "This declines the membership application and emails the practice contact."}
      </p>
      {closes.length > 0 ? (
        <p
          role="note"
          className="mt-3 rounded-md bg-warning-bg px-3 py-2 font-display text-sm text-warning-ink"
        >
          This also closes the {listed(closes)} prescription access{" "}
          {closes.length === 1 ? "request" : "requests"}.
        </p>
      ) : null}
      <form
        className="mt-4 space-y-3"
        onSubmit={async (event) => {
          event.preventDefault();
          const trimmed = reason.trim();
          const ok = await onConfirm(trimmed || undefined);
          if (ok) {
            setReason("");
            dialogRef.current?.close();
          }
        }}
      >
        <Field
          label={
            isRevoke
              ? "Reason for revoking (optional, emailed to the practice)"
              : "Reason for declining (optional, emailed to the practice)"
          }
          hint={`${reason.length}/500`}
        >
          <textarea
            className={textareaClass}
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Missing license details, duplicate application, out of service area…"
            disabled={busy}
          />
        </Field>
        <NoticeLine notice={notice} />
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="submit" className={dangerButton} disabled={busy}>
            {busy
              ? isRevoke
                ? "Revoking…"
                : "Declining…"
              : isRevoke
                ? "Revoke membership"
                : "Decline membership"}
          </button>
          <button
            type="button"
            className={secondaryButton}
            disabled={busy}
            onClick={close}
          >
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  );
}

function ConflictOption({
  name,
  side,
  heading,
  suggested,
  selected,
  disabled,
  clientId,
  license,
  today,
  nameOf,
  onSelect,
}: {
  name: string;
  side: "pending" | "target";
  heading: string;
  suggested: boolean;
  selected: boolean;
  disabled: boolean;
  clientId: Id<"clients">;
  license: StaffLicense;
  today: string;
  nameOf: (by: string) => string;
  onSelect: () => void;
}) {
  const badge = licenseBadge(license.review, today);
  const renewal = hasPendingRenewal(license) ? license.renewal : null;
  const expiryLine =
    license.review.status === "verified"
      ? isExpired(license.review, today)
        ? `Expired ${calendarDay(license.review.expiresOn, today)}`
        : `Valid through ${calendarDay(license.review.expiresOn, today)}`
      : reviewText(license.review, nameOf, today);

  return (
    <div
      className={[
        "flex flex-col justify-between gap-2.5 rounded-md border p-3 transition-colors",
        selected
          ? "border-primary bg-primary-subtle/35"
          : "border-border bg-bg",
      ].join(" ")}
    >
      <label className="flex min-h-11 cursor-pointer items-start gap-2.5 sm:min-h-0">
        <input
          type="radio"
          name={name}
          value={side}
          checked={selected}
          required
          disabled={disabled}
          onChange={onSelect}
          className="mt-0.5 size-4 shrink-0 accent-primary"
        />
        <span className="min-w-0 space-y-1 text-sm">
          <span className="flex flex-wrap items-center gap-1.5 font-medium text-ink">
            <span>{heading}</span>
            {suggested ? (
              <span className="text-xs font-normal text-muted">Suggested</span>
            ) : null}
          </span>
          <span className="flex flex-wrap items-center gap-1.5">
            <Badge tone={badge.tone}>{badge.label}</Badge>
            {renewal ? <Badge tone="caution">Renewal waiting</Badge> : null}
          </span>
          <span className="block tabular-nums text-ink [overflow-wrap:anywhere]">
            License {license.number}
          </span>
          <span className="block text-xs text-ink-secondary [overflow-wrap:anywhere]">
            {license.practitioner
              ? `Practitioner: ${license.practitioner}`
              : "No practitioner named"}
          </span>
          <span className="block text-xs tabular-nums text-muted [overflow-wrap:anywhere]">
            {expiryLine}
          </span>
          {renewal ? (
            <span className="block text-xs tabular-nums text-ink-secondary [overflow-wrap:anywhere]">
              Renewal: License {renewal.number} · {renewal.practitioner}
            </span>
          ) : null}
        </span>
      </label>

      <div className="space-y-2 border-t border-border/60 pt-2">
        {license.document ? (
          <ViewDocument
            key={license.document.key}
            clientId={clientId}
            state={license.state}
            document={license.document}
            context={`for ${side === "pending" ? "application" : "existing"} ${license.state} license ${license.number}`}
            compact
            align="start"
          />
        ) : (
          <p className="text-xs text-muted">No document</p>
        )}
        {renewal?.document ? (
          <div className="space-y-1 pt-1">
            <p className="text-xs text-muted">Renewal document</p>
            <ViewDocument
              key={renewal.document.key}
              clientId={clientId}
              state={license.state}
              document={renewal.document}
              context={`for ${side === "pending" ? "application" : "existing"} ${license.state} renewal ${renewal.number}`}
              compact
              align="start"
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Says what happens to each Rx license before staff link a duplicate, so no
 * license work is lost unseen. Disjoint states move whole; same-state conflicts
 * let staff compare both credentials and pick which stays active.
 * Mount while open so `licenseDispositions` subscribes only on demand and
 * snapshots what staff reviewed.
 */
export function MergeDuplicateDialog({
  pendingClientId,
  targetClientId,
  pendingName,
  targetName,
  busy,
  notice,
  onClearNotice,
  onConfirm,
  onClose,
}: {
  pendingClientId: Id<"clients">;
  targetClientId: Id<"clients">;
  pendingName: string;
  targetName: string;
  busy: boolean;
  notice: Notice;
  onClearNotice: () => void;
  onConfirm: (
    licenseChoices: LicenseChoice[],
  ) => Promise<{ ok: boolean; code?: string }>;
  onClose: () => void;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const today = useToday();
  const nameOf = useStaffName();
  const dispositions = useQuery(api.clients.licenseDispositions, {
    pendingClientId,
    targetClientId,
  });
  const [seen, setSeen] = useState<StaffDisposition[] | null>(null);
  const [choices, setChoices] = useState<Record<string, "pending" | "target">>(
    {},
  );

  if (seen === null && dispositions !== undefined) {
    setSeen(dispositions);
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  const shown = seen ?? dispositions;
  const stale = Boolean(
    seen && dispositions && dispositionsChanged(dispositions, seen),
  );
  const moving = shown?.filter((item) => item.kind === "moves") ?? [];
  const conflicts = shown?.filter((item) => item.kind === "conflict") ?? [];
  const hasBlockedRenewal =
    shown !== undefined &&
    blockedConflictRenewals(shown, choices, pendingClientId, targetClientId)
      .length > 0;

  function showUpdate() {
    if (!dispositions) return;
    onClearNotice();
    setSeen(dispositions);
    setChoices({});
  }

  function close() {
    if (busy) return;
    onClearNotice();
    onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      className={`m-auto max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg border border-border bg-bg p-5 text-ink backdrop:bg-black/40 ${
        conflicts.length > 0 ? "max-w-2xl" : "max-w-md"
      }`}
    >
      <h2
        id={titleId}
        className="font-display text-lg font-semibold [text-wrap:balance]"
      >
        Link {pendingName} to {targetName}?
      </h2>
      <p className="mt-2 font-display text-sm text-ink-secondary">
        Linking attaches the applicant to {targetName}, moves any saved products
        and open price requests over, and removes the duplicate application.
      </p>

      <div role="status" aria-live="polite">
        {stale ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md bg-warning-bg px-3 py-2 font-display text-sm text-warning-ink">
            <p className="min-w-0">
              These licenses changed while you were reviewing them. Review the
              update before linking.
            </p>
            <button
              type="button"
              className="inline-flex h-11 shrink-0 items-center rounded-md border border-warning-ink/30 bg-bg px-3 font-display text-xs font-medium text-ink hover:bg-surface sm:h-9"
              onClick={showUpdate}
            >
              Show the update
            </button>
          </div>
        ) : null}
      </div>

      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (!shown || stale || busy || hasBlockedRenewal) return;
          const result = await onConfirm(buildLicenseChoices(shown, choices));
          if (result.ok) {
            onClose();
          } else if (
            (result.code === "license_changed" ||
              result.code === "renewal_waiting") &&
            dispositions &&
            seen &&
            dispositionsChanged(dispositions, seen)
          ) {
            setSeen(dispositions);
            setChoices({});
          }
        }}
      >
        {shown === undefined ? (
          <p className="mt-3 font-display text-sm text-muted">
            Checking Rx licenses…
          </p>
        ) : (
          <div className="mt-3 space-y-3 font-display text-sm">
            {moving.length > 0 ? (
              <div className="rounded-md bg-surface px-3 py-2.5">
                <h3 className="text-xs font-medium text-muted">
                  Moves to {targetName}
                </h3>
                <ul className="mt-1.5 space-y-1 text-ink">
                  {moving.map(({ state, moving: lic }) => {
                    const badge = licenseBadge(lic.review, today);
                    return (
                      <li
                        key={state}
                        className="flex flex-wrap items-center gap-x-2 gap-y-1"
                      >
                        <span className="font-semibold">{state}</span>
                        <span className="tabular-nums text-ink-secondary [overflow-wrap:anywhere]">
                          License {lic.number}
                        </span>
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                        {lic.review.status === "verified" ? (
                          <span className="text-xs tabular-nums text-muted">
                            {isExpired(lic.review, today)
                              ? "Expired"
                              : "Valid through"}{" "}
                            {calendarDay(lic.review.expiresOn, today)}
                          </span>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}

            {conflicts.map((conflict) => {
              const selected = choices[conflict.state] ?? conflict.suggested;
              const groupName = `merge-license-${conflict.state}`;
              const blocked = blockedConflictRenewal(
                conflict,
                selected,
                pendingClientId,
                targetClientId,
              );
              const bothPendingRenewal =
                hasPendingRenewal(conflict.pending) &&
                hasPendingRenewal(conflict.target);
              return (
                <fieldset
                  key={conflict.state}
                  className="space-y-2.5 rounded-md border border-border bg-surface p-3"
                >
                  <legend className="px-1 font-medium text-ink">
                    {conflict.state} license — choose which stays active
                  </legend>
                  <p className="text-xs text-ink-secondary">
                    {bothPendingRenewal
                      ? `Both practices hold a ${conflict.state} license with a renewal waiting. Review at least one renewal before linking.`
                      : blocked
                        ? `Both practices hold a ${conflict.state} license. An unanswered renewal cannot move into history — keep the side with the waiting renewal or review it first.`
                        : `Both practices hold a ${conflict.state} license. The one you choose stays active; the other moves to its history.`}
                  </p>
                  <div role="status" aria-live="polite">
                    {blocked ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-warning-bg px-3 py-2 text-xs text-warning-ink">
                        <p className="min-w-0 font-medium">
                          {conflict.state} has a renewal waiting. Review it
                          before linking.
                        </p>
                        <Link
                          href={blocked.href}
                          onClick={(event) => {
                            const [path, hash] = blocked.href.split("#");
                            if (
                              hash &&
                              typeof window !== "undefined" &&
                              window.location.pathname === path
                            ) {
                              event.preventDefault();
                              close();
                              window.history.replaceState(null, "", `#${hash}`);
                              requestAnimationFrame(() => {
                                const row = document.getElementById(hash);
                                row?.scrollIntoView({ block: "start" });
                                row?.focus({ preventScroll: true });
                              });
                              return;
                            }
                            close();
                          }}
                          className="shrink-0 font-medium underline underline-offset-2 hover:opacity-80"
                        >
                          Review {conflict.state} renewal
                        </Link>
                      </div>
                    ) : null}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <ConflictOption
                      name={groupName}
                      side="pending"
                      heading={`Keep ${pendingName} (application)`}
                      suggested={conflict.suggested === "pending"}
                      selected={selected === "pending"}
                      disabled={busy || stale}
                      clientId={pendingClientId}
                      license={conflict.pending}
                      today={today}
                      nameOf={nameOf}
                      onSelect={() => {
                        onClearNotice();
                        setChoices((prev) => ({
                          ...prev,
                          [conflict.state]: "pending",
                        }));
                      }}
                    />
                    <ConflictOption
                      name={groupName}
                      side="target"
                      heading={`Keep ${targetName} (existing)`}
                      suggested={conflict.suggested === "target"}
                      selected={selected === "target"}
                      disabled={busy || stale}
                      clientId={targetClientId}
                      license={conflict.target}
                      today={today}
                      nameOf={nameOf}
                      onSelect={() => {
                        onClearNotice();
                        setChoices((prev) => ({
                          ...prev,
                          [conflict.state]: "target",
                        }));
                      }}
                    />
                  </div>
                </fieldset>
              );
            })}
          </div>
        )}

        <div className="mt-3">
          <NoticeLine notice={notice} />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="submit"
            className={primaryButton}
            disabled={busy || shown === undefined || stale || hasBlockedRenewal}
          >
            {busy ? "Linking…" : "Link to existing"}
          </button>
          <button
            type="button"
            className={secondaryButton}
            disabled={busy}
            onClick={close}
          >
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  );
}
