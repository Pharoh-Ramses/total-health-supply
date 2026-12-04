"use client";

import { useAction, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import {
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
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
import { eventDay, fileSize, isExpired, rxBadges } from "@/lib/rx-approval";

/** Today on the business calendar, fixed when the component mounts. */
export function useToday(): string {
  const [today] = useState(() => businessDay(Date.now()));
  return today;
}

export function RxBadges({ rx, today }: { rx: RxStanding; today: string }) {
  return rxBadges(rx, today).map((badge) => (
    <Badge key={badge.label} tone={badge.tone}>
      {badge.label}
    </Badge>
  ));
}

const quietDanger =
  "inline-flex h-10 items-center rounded-md border border-border bg-bg px-4 font-display text-sm font-medium text-ink-secondary hover:bg-surface-raised hover:text-danger disabled:opacity-60";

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

type Action = "verify" | "renew" | "decline" | "revoke";
type Outcome = { clientName: string; state: string; expiresOn: string };

/** What staff can do to a license in each review state. An expired license is a verified one, renewed the same way. */
const ACTIONS_FOR: Record<Status, Action[]> = {
  requested: ["verify", "decline"],
  verified: ["renew", "revoke"],
  declined: [],
  revoked: [],
};

const ACTIONS: Record<
  Action,
  {
    open: string;
    openClass: string;
    form: "expiry" | "reason";
    submit: (state: string) => string;
    effect: (state: string) => string;
    done: (outcome: Outcome) => string;
  }
> = {
  verify: {
    open: "Verify license…",
    openClass: primaryButton,
    form: "expiry",
    submit: (state) => `Verify ${state} license`,
    effect: (state) => `Approves Rx for ${state} and emails the practice.`,
    done: ({ clientName, state, expiresOn }) =>
      `${clientName} is Rx approved for ${state} until ${expiresOn}. They were emailed.`,
  },
  renew: {
    open: "Update expiry…",
    openClass: secondaryButton,
    form: "expiry",
    submit: () => "Save expiry",
    effect: () => "Emails the practice the new date.",
    done: ({ state, expiresOn }) =>
      `The ${state} license is valid through ${expiresOn}. The practice was emailed.`,
  },
  decline: {
    open: "Decline license…",
    openClass: secondaryButton,
    form: "reason",
    submit: () => "Decline license",
    effect: () => "Emails the practice the reason.",
    done: ({ clientName, state }) =>
      `Declined ${clientName}'s ${state} license. They were emailed the reason.`,
  },
  revoke: {
    open: "Revoke Rx approval…",
    openClass: quietDanger,
    form: "reason",
    submit: (state) => `Revoke ${state} Rx approval`,
    effect: (state) =>
      `Ends Rx approval for ${state} at once and emails the practice the reason.`,
    done: ({ clientName, state }) =>
      `Revoked ${clientName}'s Rx approval for ${state}. They were emailed the reason.`,
  },
};

function reviewText(
  review: LicenseReview,
  nameOf: (by: string) => string,
  today: string,
): string {
  const on = eventDay(review.at, today);
  switch (review.status) {
    case "requested":
      return `Requested ${on} by ${review.by}`;
    case "verified":
      return `Verified ${on} by ${nameOf(review.by)}, valid through ${review.expiresOn}${review.note ? `. Checked: ${review.note}` : ""}`;
    case "declined":
      return `Declined ${on} by ${nameOf(review.by)}: ${review.reason}`;
    case "revoked":
      return `Revoked ${on} by ${nameOf(review.by)}: ${review.reason}`;
  }
}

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

/**
 * One state's license with its review history and the actions its review
 * allows, done in place. A refusal shows here; a finished action goes to
 * `onResolved`, since the row changes or leaves once the license is answered.
 */
export function RxReview({
  clientId,
  clientName,
  license,
  onResolved,
}: {
  clientId: Id<"clients">;
  clientName: string;
  license: StaffLicense;
  onResolved: (text: string) => void;
}) {
  const today = useToday();
  const nameOf = useStaffName();
  const command = useCommand();
  const [open, setOpen] = useState<Action | null>(null);
  const { state, review } = license;
  const badge = isExpired(review, today)
    ? { label: "Expired", tone: "caution" as const }
    : STATUS_BADGE[review.status];
  const earlier = [...license.history].reverse();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!open) return;
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const done = ACTIONS[open].done({
      clientName,
      state,
      expiresOn: text("expiresOn"),
    });
    const outcome =
      ACTIONS[open].form === "expiry"
        ? await command.run(
            "client.license.verify",
            {
              clientId,
              state,
              number: license.number,
              expiresOn: text("expiresOn"),
              ...(text("note") ? { note: text("note") } : {}),
              reviewedAt: review.at,
            },
          )
        : await command.run(
            open === "decline"
              ? "client.license.decline"
              : "client.license.revoke",
            { clientId, state, reason: text("reason"), reviewedAt: review.at },
          );
    if (!outcome.ok) return;
    setOpen(null);
    onResolved(done);
  }

  return (
    <div className="space-y-3 font-display text-sm">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 space-y-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-ink">
            <span className="font-semibold">{state}</span>
            <span className="tabular-nums [overflow-wrap:anywhere]">
              License {license.number}
            </span>
            <Badge tone={badge.tone}>{badge.label}</Badge>
          </p>
          <p className="text-ink-secondary">
            {license.practitioner
              ? `Practitioner: ${license.practitioner}`
              : "No practitioner named"}
          </p>
          <p className="text-xs tabular-nums text-muted">
            {reviewText(review, nameOf, today)}
          </p>
        </div>
        {license.document ? (
          <ViewDocument
            clientId={clientId}
            state={state}
            document={license.document}
          />
        ) : (
          <p className="text-xs text-muted">No document</p>
        )}
      </div>

      {earlier.length > 0 ? (
        <div>
          <h4 className="text-xs text-muted">Earlier reviews</h4>
          <ul className="mt-1 space-y-0.5 text-xs tabular-nums text-ink-secondary">
            {earlier.map((entry) => (
              <li key={`${entry.status}:${entry.at}`}>
                {reviewText(entry, nameOf, today)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {open === null && ACTIONS_FOR[review.status].length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {ACTIONS_FOR[review.status].map((action) => (
            <button
              key={action}
              type="button"
              className={ACTIONS[action].openClass}
              disabled={command.busy}
              onClick={() => {
                command.setNotice(null);
                setOpen(action);
              }}
            >
              {ACTIONS[action].open}
            </button>
          ))}
        </div>
      ) : null}

      {open ? (
        <form
          onSubmit={onSubmit}
          aria-label={ACTIONS[open].submit(state)}
          className="space-y-3 rounded-md bg-surface p-3 sm:p-4"
        >
          {ACTIONS[open].form === "expiry" ? (
            <ExpiryFields today={today} focus />
          ) : (
            <Field label="Reason, emailed to the practice">
              <textarea
                name="reason"
                required
                maxLength={500}
                // Opened by a click, so the reason is what staff type next.
                autoFocus
                className={`${textareaClass} min-h-20`}
                placeholder={
                  open === "decline"
                    ? "The number is not on the state board, the name does not match…"
                    : "The board lists the license as suspended…"
                }
              />
            </Field>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <p className="w-full text-xs text-muted sm:mr-auto sm:w-auto">
              {ACTIONS[open].effect(state)}
            </p>
            <button
              type="button"
              className={secondaryButton}
              disabled={command.busy}
              onClick={() => setOpen(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={
                ACTIONS[open].form === "reason" ? dangerButton : primaryButton
              }
              disabled={command.busy}
            >
              {command.busy ? "Saving…" : ACTIONS[open].submit(state)}
            </button>
          </div>
        </form>
      ) : null}

      <NoticeLine notice={command.notice} />
    </div>
  );
}

const VIEW_PROBLEM = {
  missing: "No document is on file for this license any more.",
  unavailable:
    "Document storage is not set up on this deployment, so the file can't be opened.",
} as const;

/**
 * Asks for a five-minute link on click. The tab opens inside the click, so
 * pop-up blockers allow it, and moves to the file once the link arrives.
 */
function ViewDocument({
  clientId,
  state,
  document,
}: {
  clientId: Id<"clients">;
  state: string;
  document: NonNullable<StaffLicense["document"]>;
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
      const view = await viewUrl({ clientId, state });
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
    <div className="flex min-w-0 max-w-full flex-col items-start gap-1 sm:max-w-64 sm:items-end">
      <button
        type="button"
        className={secondaryButton}
        disabled={busy}
        onClick={() => void onView()}
      >
        {busy ? "Opening…" : "View document"}
      </button>
      <p className="max-w-full truncate text-xs text-muted" title={document.name}>
        {document.name} · {fileSize(document.size)}
      </p>
      {problem ? (
        <p role="alert" className="text-xs font-medium text-ink sm:text-right">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

const DOCUMENT_TYPES: readonly string[] = LICENSE_DOCUMENT_TYPES;

function documentProblem(file: File): string | null {
  if (!DOCUMENT_TYPES.includes(file.type))
    return "Upload a PDF, JPG, PNG, or WebP file.";
  if (file.size === 0) return "The file is empty.";
  if (file.size > LICENSE_DOCUMENT_MAX_BYTES) return "The file is over 10 MB.";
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

/**
 * Staff add a license they collected by phone or email, which approves the
 * client for Rx in that state. Adding a state that has a license replaces it.
 */
export function AddLicense({
  clientId,
  clientName,
  licenses,
  initial,
  defaultOpen,
  onResolved,
}: {
  clientId: Id<"clients">;
  clientName: string;
  licenses: readonly StaffLicense[];
  initial: { state: string; number: string };
  defaultOpen: boolean;
  onResolved: (text: string) => void;
}) {
  const today = useToday();
  const command = useCommand();
  const [open, setOpen] = useState(defaultOpen);
  const [clicked, setClicked] = useState(false);
  const [code, setCode] = useState(initial.state);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploaded = useRef<{ file: File; document: LicenseDocument } | null>(
    null,
  );
  const available = useQuery(api.licenseDocuments.available, {});
  const uploadUrl = useAction(api.licenseDocuments.staffUploadUrl);
  const replacing = licenses.find((license) => license.state === code);
  const busy = command.busy || uploading;

  function onPick(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0] ?? null;
    const problem = picked ? documentProblem(picked) : null;
    command.setNotice(problem ? { tone: "error", text: problem } : null);
    if (problem) event.target.value = "";
    setFile(problem ? null : picked);
  }

  function onRemove() {
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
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
    const outcome = await command.run(
      "client.license.verify",
      {
        clientId,
        state: code,
        number: text("number"),
        ...(text("practitioner") ? { practitioner: text("practitioner") } : {}),
        expiresOn,
        ...(text("note") ? { note: text("note") } : {}),
        ...(document ? { document } : {}),
        reviewedAt: replacing?.review.at ?? null,
      },
    );
    if (!outcome.ok) return;
    element.reset();
    onRemove();
    uploaded.current = null;
    setCode(initial.state);
    setOpen(false);
    onResolved(
      `Added the ${code} license. ${clientName} is Rx approved for ${code} until ${expiresOn}. They were emailed.`,
    );
  }

  return (
    <div className="space-y-3 rounded-b-lg border-t border-border bg-surface px-5 py-3 font-display text-sm">
      {open ? (
        <form onSubmit={onSubmit} aria-label="Add license" className="space-y-4 pt-1">
          <div>
            <h3 className="font-medium text-ink">Add license</h3>
            <p className="mt-0.5 text-xs text-muted">
              For a license you collected by phone or email. Check it with the
              state board first.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-[6rem_minmax(0,1fr)_minmax(0,1fr)]">
            <Field label="State">
              <input
                name="state"
                required
                value={code}
                onChange={(event) =>
                  setCode(
                    event.target.value
                      .toUpperCase()
                      .replace(/[^A-Z]/g, "")
                      .slice(0, 2),
                  )
                }
                pattern="[A-Z]{2}"
                title="Two-letter state code, like TX"
                autoCapitalize="characters"
                autoComplete="off"
                placeholder="TX"
                // Opened by a click, so the state is what staff type next.
                autoFocus={clicked}
                className={`${inputClass} uppercase`}
              />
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
            <div className="space-y-1.5">
              <Field
                label="License document"
                hint="Optional. PDF, JPG, PNG, or WebP up to 10 MB. Only staff can open it."
              >
                <input
                  ref={fileInput}
                  type="file"
                  name="document"
                  accept={LICENSE_DOCUMENT_TYPES.join(",")}
                  disabled={available === undefined || busy}
                  onChange={onPick}
                  className="block w-full max-w-full text-sm text-ink-secondary file:mr-3 file:h-9 file:cursor-pointer file:rounded-md file:border file:border-border file:bg-bg file:px-3 file:font-display file:text-sm file:font-medium file:text-ink hover:file:bg-surface-raised"
                />
              </Field>
              {file ? (
                <p className="flex flex-wrap items-center gap-x-2 text-xs text-ink-secondary">
                  <span className="min-w-0 truncate">
                    {file.name} · {fileSize(file.size)}
                  </span>
                  <button
                    type="button"
                    className="font-medium text-primary underline-offset-2 hover:underline disabled:opacity-60"
                    disabled={busy}
                    onClick={onRemove}
                  >
                    Remove
                  </button>
                </p>
              ) : null}
            </div>
          )}
          {replacing ? (
            <p
              role="note"
              className="rounded-md bg-warning-bg px-3 py-2 text-warning-ink"
            >
              This replaces the {code} license on file (number{" "}
              {replacing.number},{" "}
              {isExpired(replacing.review, today)
                ? "expired"
                : STATUS_BADGE[replacing.review.status].label.toLowerCase()}
              ).
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <p className="w-full text-xs text-muted sm:mr-auto sm:w-auto">
              Approves Rx for the state and emails the practice.
            </p>
            <button
              type="button"
              className={secondaryButton}
              disabled={busy}
              onClick={() => {
                command.setNotice(null);
                setOpen(false);
              }}
            >
              Cancel
            </button>
            <button type="submit" className={primaryButton} disabled={busy}>
              {uploading
                ? "Uploading document…"
                : command.busy
                  ? "Saving…"
                  : "Add license"}
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-ink-secondary">
            Collected a license by phone or email?
          </p>
          <button
            type="button"
            className={secondaryButton}
            onClick={() => {
              command.setNotice(null);
              setClicked(true);
              setOpen(true);
            }}
          >
            Add license
          </button>
        </div>
      )}
      <NoticeLine notice={command.notice} />
    </div>
  );
}
