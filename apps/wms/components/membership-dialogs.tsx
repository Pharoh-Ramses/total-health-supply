"use client";

import { useId, useState, type RefObject } from "react";

import {
  Field,
  NoticeLine,
  dangerButton,
  primaryButton,
  secondaryButton,
  textareaClass,
  type Notice,
} from "@/components/ui";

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

export function waitingAge(at: number): string {
  const days = Math.floor((Date.now() - at) / DAY);
  const date = new Date(at).toLocaleDateString("en-US", {
    dateStyle: "medium",
  });
  if (days < 1) return `Arrived today · ${date}`;
  return `Waiting ${days} ${days === 1 ? "day" : "days"} · ${date}`;
}

export function DeclineMembershipDialog({
  dialogRef,
  clientName,
  mode = "decline",
  busy,
  notice,
  onConfirm,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  clientName: string;
  mode?: "decline" | "revoke";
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
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            className={secondaryButton}
            disabled={busy}
            onClick={close}
          >
            Cancel
          </button>
          <button type="submit" className={dangerButton} disabled={busy}>
            {busy
              ? isRevoke
                ? "Revoking…"
                : "Declining…"
              : isRevoke
                ? "Revoke membership"
                : "Confirm decline"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function MergeDuplicateDialog({
  dialogRef,
  pendingName,
  targetName,
  busy,
  notice,
  onConfirm,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  pendingName: string;
  targetName: string;
  busy: boolean;
  notice: Notice;
  onConfirm: () => Promise<boolean>;
}) {
  const titleId = useId();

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
      <div className="mt-3">
        <NoticeLine notice={notice} />
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          className={secondaryButton}
          disabled={busy}
          onClick={() => dialogRef.current?.close()}
        >
          Cancel
        </button>
        <button
          type="button"
          className={primaryButton}
          disabled={busy}
          onClick={async () => {
            const ok = await onConfirm();
            if (ok) dialogRef.current?.close();
          }}
        >
          {busy ? "Linking…" : "Link to existing"}
        </button>
      </div>
    </dialog>
  );
}
