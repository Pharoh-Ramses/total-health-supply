"use client";

import { useQuery } from "convex/react";
import { useId, useState, type RefObject } from "react";

import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";

import {
  Field,
  NoticeLine,
  dangerButton,
  primaryButton,
  secondaryButton,
  textareaClass,
  type Notice,
} from "@/components/ui";
import { listed } from "@/lib/rx-approval";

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
        {isRevoke ? `Revoke ${clientName}'s membership?` : `Decline ${clientName}?`}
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

/** Says what happens to each Rx license before staff link a duplicate, so no license work is lost unseen. */
export function MergeDuplicateDialog({
  dialogRef,
  pendingClientId,
  targetClientId,
  pendingName,
  targetName,
  busy,
  notice,
  onConfirm,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  pendingClientId: Id<"clients">;
  targetClientId: Id<"clients">;
  pendingName: string;
  targetName: string;
  busy: boolean;
  notice: Notice;
  onConfirm: () => Promise<boolean>;
}) {
  const titleId = useId();
  const dispositions = useQuery(api.clients.licenseDispositions, {
    pendingClientId,
    targetClientId,
  });

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-border bg-bg p-5 text-ink backdrop:bg-black/40"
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
      {dispositions === undefined ? (
        <p className="mt-3 font-display text-sm text-muted">
          Checking Rx licenses…
        </p>
      ) : dispositions.length > 0 ? (
        <div className="mt-3 rounded-md bg-surface px-3 py-2 font-display text-sm">
          <h3 className="text-xs text-muted">Rx licenses</h3>
          <ul className="mt-1 space-y-1 text-ink">
            {dispositions.map((disposition) => (
              <li key={disposition.state}>{disposition.text}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="mt-3">
        <NoticeLine notice={notice} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className={primaryButton}
          disabled={busy || dispositions === undefined}
          onClick={async () => {
            const ok = await onConfirm();
            if (ok) dialogRef.current?.close();
          }}
        >
          {busy ? "Linking…" : "Link to existing"}
        </button>
        <button
          type="button"
          className={secondaryButton}
          disabled={busy}
          onClick={() => dialogRef.current?.close()}
        >
          Cancel
        </button>
      </div>
    </dialog>
  );
}
