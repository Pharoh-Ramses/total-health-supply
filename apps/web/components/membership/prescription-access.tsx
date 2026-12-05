"use client";

import type { RxStanding, ShopperLicense } from "@ths/backend/licenses";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";

import { renewLicenseAction, requestRxAction } from "@/app/actions/members";
import { AccountIcon } from "@/components/account/account-icon";
import { LicenseDocumentInput, type UploadStatus } from "@/components/membership/license-document-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { US_STATES } from "@/lib/checkout/address";
import { TURNAROUND, type Refusal } from "@/lib/members/onboarding";
import {
  isHeldRenewal,
  isMembershipClosure,
  listStates,
  readRxRenew,
  readRxRequest,
  RX_FIELDS,
  RX_REMOVE_DOCUMENT,
  RX_ROW_BADGE,
  rxRowId,
  rxRows,
  stateName,
  TONE_BADGE,
  UPLOAD_FAILED_REFUSAL,
  type Membership,
  type RxRow,
  type RxRowAction,
} from "@/lib/members/prescription";
import { cn } from "@/lib/utils";

/** What the request form starts with: the practice's own license and contact, or the state's license on file. */
export type RxRequestDefaults = { state: string; number: string; practitioner: string };

/**
 * Why the form is open: a first request, which starts from the practice
 * license, another state beside the rows, a correction, a new try after a
 * decline or revocation, an expired renewal, or a renewal beside a current
 * approval.
 */
type FormMode = "new" | "add" | "update" | "again" | "renew" | "renew_current" | "update_renewal" | "renew_again";

type OpenForm = {
  mode: FormMode;
  defaults: RxRequestDefaults;
  /** The file on record for the state, which the backend keeps while the number is unchanged. */
  documentOnFile: string | null;
  /** True when updating a renewal after the prior approval already passed its expiry date. */
  priorExpired?: boolean;
  /** False while membership is still pending, so renewal copy does not claim active purchasing access. */
  membershipApproved?: boolean;
  /** The row the form opened under, or null for one below the rows. */
  row: string | null;
  /** The control that opened the form, which takes focus back on Cancel. */
  opener: string;
};

const FORM_MODE: Record<RxRowAction, FormMode> = {
  update: "update",
  again: "again",
  renew: "renew",
  renew_current: "renew_current",
  update_renewal: "update_renewal",
  renew_again: "renew_again",
};

function actionLabel(row: RxRow, action: RxRowAction): string {
  switch (action) {
    case "update":
      return "Update request";
    case "again":
      return "Request again";
    case "renew":
      return "Send renewed license";
    case "renew_current":
      return "Send renewed license";
    case "update_renewal":
      return "Update renewal";
    case "renew_again":
      return "Send again";
  }
}

function actionVariant(row: RxRow, action: RxRowAction): "primary" | "secondary" {
  if (action === "update" || action === "update_renewal") return "secondary";
  if (action === "renew_current" && row.status !== "expiring") return "secondary";
  return "primary";
}

type PrescriptionAccessProps = {
  licenses: ReadonlyArray<ShopperLicense>;
  todo: RxStanding["todo"];
  membership: Membership;
  today: string;
  email: string;
  canReapply: boolean;
  uploadsAvailable: boolean;
  defaults: RxRequestDefaults;
};

const openerId = (state: string | null) => (state ? `rx-action-${state}` : "rx-add");

/** Prescription access per state, with inline forms to ask for it, correct it, or renew it. */
export function PrescriptionAccess({
  licenses,
  todo,
  membership,
  today,
  email,
  canReapply,
  uploadsAvailable,
  defaults,
}: PrescriptionAccessProps) {
  const [form, setForm] = useState<OpenForm | null>(null);
  const [sent, setSent] = useState<{ state: string; mode: FormMode; priorExpired?: boolean } | null>(null);
  const status = useRef<HTMLParagraphElement>(null);
  useArrival();

  const rows = rxRows(licenses, membership, today);
  const heldStates = rows
    .filter((row) => isMembershipClosure(row.license.review) || isHeldRenewal(row.license))
    .map((row) => row.license.state);
  /** States that take no new request: one is in review, or an approval is current. */
  const taken = new Map<string, string>(
    rows.flatMap((row): Array<[string, string]> =>
      row.status === "in_review"
        ? [[row.license.state, "in review"]]
        : row.status === "renewing"
          ? [[row.license.state, "renewal in review"]]
          : row.status === "verified" || (row.status === "renewal_declined" && membership === "pending")
            ? [[row.license.state, "verified — membership pending"]]
            : row.status === "approved" || row.status === "renewal_declined" || row.status === "expiring"
              ? [[row.license.state, "approved"]]
              : [],
    ),
  );
  const canRequest = membership !== "declined";

  function open(next: OpenForm) {
    setSent(null);
    setForm(next);
  }

  function close() {
    const opener = form?.opener;
    setForm(null);
    requestAnimationFrame(() => (opener ? document.getElementById(opener)?.focus() : undefined));
  }

  function done(state: string, mode: FormMode, priorExpired?: boolean) {
    setForm(null);
    setSent({ state, mode, priorExpired });
    requestAnimationFrame(() => status.current?.focus());
  }

  function openFor(row: RxRow, action: RxRowAction) {
    const { license } = row;
    const isCurrentRenewal = action === "renew_current" || action === "update_renewal" || action === "renew_again";
    const source = isCurrentRenewal && license.renewal ? license.renewal : license;
    const priorExpired = license.review.status === "verified" && license.review.expiresOn < today;
    open({
      mode: FORM_MODE[action],
      defaults: {
        state: license.state,
        number: source.number,
        practitioner: source.practitioner ?? defaults.practitioner,
      },
      documentOnFile:
        action === "update_renewal"
          ? (license.renewal?.document?.name ?? null)
          : isCurrentRenewal
            ? null
            : (license.document?.name ?? null),
      priorExpired,
      membershipApproved: membership === "approved",
      row: license.state,
      opener: openerId(license.state),
    });
  }

  const requestForm = (place: string | null) =>
    form && form.row === place ? (
      <RxRequestForm
        key={`${form.mode}-${form.row ?? "new"}`}
        form={form}
        taken={taken}
        uploadsAvailable={uploadsAvailable}
        onCancel={close}
        onSent={done}
      />
    ) : null;

  // On phones the rows take the step's full width, and so does everything that lines up with them.
  return (
    <div className={cn(rows.length > 0 && "-ml-11 sm:ml-0")}>
      {rows.length > 0 ? (
        <ul className="space-y-2">
          {rows.map((row) => (
            <RxLicenseRow key={row.license.state} row={row} badge={rows.length > 1}>
              {row.action && canRequest && !form ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {row.status === "approved" && row.action === "renew_current" ? (
                    <button
                      id={openerId(row.license.state)}
                      type="button"
                      onClick={() => openFor(row, row.action!)}
                      className="inline-flex min-h-11 items-center text-sm font-medium text-ink-secondary underline decoration-border-strong underline-offset-4 hover:text-primary hover:decoration-primary sm:min-h-0"
                    >
                      Have a renewed license? Send it
                      <span className="sr-only"> for {stateName(row.license.state)}</span>
                    </button>
                  ) : (
                    <Button
                      id={openerId(row.license.state)}
                      type="button"
                      variant={actionVariant(row, row.action)}
                      size="sm"
                      className="min-h-11 sm:min-h-0"
                      onClick={() => openFor(row, row.action!)}
                    >
                      {actionLabel(row, row.action)}
                      <span className="sr-only"> for {stateName(row.license.state)}</span>
                    </Button>
                  )}
                </div>
              ) : null}
              {requestForm(row.license.state)}
            </RxLicenseRow>
          ))}
        </ul>
      ) : canRequest ? (
        <p>
          {todo === "add_license"
            ? "Your practice has ordered prescription products before, but we have no license on file. Add it so we can verify it with the state board."
            : "Ask for it if your practice orders prescription products."}
        </p>
      ) : null}

      <p
        ref={status}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        className={cn("outline-none", sent && "mt-3 flex items-start gap-2 font-medium text-success-ink")}
      >
        {sent ? (
          <>
            <AccountIcon name="check" className="mt-0.5 size-4 shrink-0" />
            <span>
              {sent.mode === "renew_current" || sent.mode === "update_renewal" || sent.mode === "renew_again" ? (
                <>
                  Renewed license {sent.mode === "update_renewal" ? "updated" : "sent"} for {stateName(sent.state)}.{" "}
                  {sent.priorExpired || membership !== "approved"
                    ? `We'll verify it with the ${stateName(sent.state)} board, ${TURNAROUND}, and email `
                    : `Your current approval continues while we verify it with the ${stateName(sent.state)} board, ${TURNAROUND}, and email `}
                  <span className="[overflow-wrap:anywhere]">{email}</span>
                  {" when it's done."}
                </>
              ) : (
                <>
                  Request {sent.mode === "update" ? "updated" : "sent"} for {stateName(sent.state)}. We&apos;ll verify
                  the license with the {stateName(sent.state)} board, {TURNAROUND}, and email{" "}
                  <span className="[overflow-wrap:anywhere]">{email}</span>
                  {" when it's done."}
                </>
              )}
            </span>
          </>
        ) : null}
      </p>

      {!canRequest ? (
        rows.length > 0 ? (
          heldStates.length > 0 ? (
            <p className="mt-2.5 text-sm text-ink-secondary">
              {canReapply
                ? `Reapplying picks your ${listStates(heldStates)} ${heldStates.length === 1 ? "request" : "requests"} back up.`
                : `Your ${listStates(heldStates)} ${heldStates.length === 1 ? "request resumes" : "requests resume"} once the practice reapplies.`}
            </p>
          ) : null
        ) : (
          <p>
            {canReapply
              ? "You can ask for prescription access when you reapply."
              : "You can ask for prescription access once the practice reapplies."}
          </p>
        )
      ) : form && form.row === null ? (
        <div className={cn(rows.length === 0 && "-ml-11 sm:ml-0")}>{requestForm(null)}</div>
      ) : form ? null : rows.length > 0 ? (
        taken.size < US_STATES.length ? (
          <button
            id={openerId(null)}
            type="button"
            className="mt-2 inline-flex min-h-11 items-center gap-1.5 px-4 font-medium text-primary hover:underline sm:px-0"
            onClick={() =>
              open({
                mode: "add",
                defaults: { ...defaults, state: "", number: "" },
                documentOnFile: null,
                row: null,
                opener: openerId(null),
              })
            }
          >
            <span aria-hidden>+</span> Add another state
          </button>
        ) : null
      ) : (
        <Button
          id={openerId(null)}
          type="button"
          className="mt-3"
          onClick={() => open({ mode: "new", defaults, documentOnFile: null, row: null, opener: openerId(null) })}
        >
          {todo === "add_license" ? "Add your license" : "Request prescription access"}
        </Button>
      )}
    </div>
  );
}

/**
 * A notice on another account page links to one state's row or to the whole
 * step. The target scrolls into view and takes focus once, so the shopper
 * lands on what the notice was about, after a reload too.
 */
function useArrival() {
  useEffect(() => {
    const target = document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
    if (!target?.hasAttribute("data-arrival")) return;
    target.tabIndex = -1;
    target.addEventListener("blur", () => target.removeAttribute("tabindex"), { once: true });
    target.scrollIntoView({ block: "start" });
    target.focus({ preventScroll: true });
  }, []);
}

/**
 * One state's prescription access: its name and badge, what it means, and the
 * license behind it. The badge is left out where a badge above already says it.
 */
export function RxLicenseRow({ row, badge = true, children }: { row: RxRow; badge?: boolean; children?: ReactNode }) {
  const { license } = row;
  const { tone, label } = RX_ROW_BADGE[row.status];
  return (
    <li
      id={rxRowId(license.state)}
      data-arrival
      className="scroll-mt-32 rounded-lg border border-border bg-bg px-4 py-3 outline-none focus:ring-2 focus:ring-primary/60"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="font-display text-sm font-semibold text-ink">{stateName(license.state)}</p>
        {badge ? <Badge variant={TONE_BADGE[tone]}>{label}</Badge> : null}
      </div>
      <p className="mt-1 text-sm leading-relaxed text-ink-secondary">{row.detail}</p>
      <p className="mt-1 break-words text-xs text-muted">
        {[`License ${license.number}`, license.practitioner, license.document?.name].filter(Boolean).join(" · ")}
      </p>
      {row.status === "renewing" && license.renewal ? (
        <p className="mt-1 break-words text-xs text-ink-secondary">
          Renewed:{" "}
          {[license.renewal.number, license.renewal.practitioner, license.renewal.document?.name]
            .filter(Boolean)
            .join(" · ")}
        </p>
      ) : null}
      {row.reason ? <ReasonNote reason={row.reason} /> : null}
      {children}
    </li>
  );
}

/** Our team's words on a decline or revocation, styled the same everywhere the shopper reads one. */
export function ReasonNote({ reason, className }: { reason: string; className?: string }) {
  return (
    <div className={cn("mt-2 rounded-md border border-danger/30 bg-danger-subtle px-3 py-2", className)}>
      <p className="font-display text-xs font-semibold text-danger">Note from our team</p>
      <p className="mt-0.5 text-sm text-ink">{reason}</p>
    </div>
  );
}

const fieldId = (field: string) => `rx-request-${field.replace(".", "-")}`;

const VERIFY_LEAD = "We verify the prescriber's license with the state board before we ship prescription products.";

const FORM_COPY: Record<
  FormMode,
  {
    title: (state: string) => string;
    lead: (state: string, prefilled: boolean, membershipApproved?: boolean) => string;
    submit: string;
  }
> = {
  new: {
    title: () => "Request prescription access",
    lead: (_, prefilled) =>
      prefilled
        ? `${VERIFY_LEAD} It starts as your practice license. Change it if the prescriber's license is different.`
        : VERIFY_LEAD,
    submit: "Send request",
  },
  add: {
    title: () => "Add another state",
    lead: () => `${VERIFY_LEAD} Choose the state and enter the prescriber's license for it.`,
    submit: "Send request",
  },
  update: {
    title: (state) => `Update your ${state} request`,
    lead: () => "Correct the license details or add a copy of the license. We'll review the updated request.",
    submit: "Update request",
  },
  again: {
    title: (state) => `Request ${state} again`,
    lead: (state) => `Send the corrected license and we'll check it with the ${state} board again.`,
    submit: "Send request",
  },
  renew: {
    title: (state) => `Send your renewed ${state} license`,
    lead: (state) => `Send the renewed license and we'll verify it with the ${state} board.`,
    submit: "Send renewed license",
  },
  renew_current: {
    title: (state) => `Send your renewed ${state} license`,
    lead: (state) =>
      `Your current ${state} approval continues while we verify the renewed license with the ${state} board.`,
    submit: "Send renewed license",
  },
  update_renewal: {
    title: (state) => `Update your renewed ${state} license`,
    lead: () => "Correct the renewal details or add a copy of the renewed license. We'll review the updated renewal.",
    submit: "Update renewal",
  },
  renew_again: {
    title: (state) => `Send your renewed ${state} license again`,
    lead: (state, _, membershipApproved = true) =>
      membershipApproved
        ? `Send the corrected renewal and we'll verify it with the ${state} board. Your current approval continues meanwhile.`
        : `Send the corrected renewal and we'll verify it with the ${state} board. Prescription access starts once your membership is approved.`,
    submit: "Send renewed license",
  },
};

function RxRequestForm({
  form,
  taken,
  uploadsAvailable,
  onCancel,
  onSent,
}: {
  form: OpenForm;
  /** States that take no new request, and why. */
  taken: ReadonlyMap<string, string>;
  uploadsAvailable: boolean;
  onCancel: () => void;
  onSent: (state: string, mode: FormMode, priorExpired?: boolean) => void;
}) {
  const { mode, defaults, documentOnFile, priorExpired } = form;
  const [pending, startTransition] = useTransition();
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [upload, setUpload] = useState<UploadStatus>("none");
  const [removeOnFile, setRemoveOnFile] = useState(false);
  /** A retried or removed file clears the hold that the failed upload put on the form. */
  const onUploadChange = (status: UploadStatus) => {
    setUpload(status);
    if (status === "uploaded") setRemoveOnFile(false);
    if (status !== "failed") setRefusal((current) => (current?.code === "upload_failed" ? null : current));
  };
  const heading = useRef<HTMLHeadingElement>(null);
  const fixedState = mode === "new" || mode === "add" ? null : defaults.state;
  const copy = FORM_COPY[mode];
  const name = stateName(defaults.state);

  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    if (refusal?.field) document.getElementById(fieldId(refusal.field))?.focus();
  }, [refusal]);

  const errorFor = (field: string) => (refusal?.field === field ? refusal.message : undefined);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (upload === "failed") {
      setRefusal({ code: "upload_failed", field: RX_FIELDS.document, message: UPLOAD_FAILED_REFUSAL });
      return;
    }
    const formData = new FormData(event.currentTarget);
    const isRenewal = mode === "renew_current" || mode === "update_renewal" || mode === "renew_again";
    const input = isRenewal ? readRxRenew(formData) : readRxRequest(formData);
    setRefusal(null);
    startTransition(async () => {
      const result = isRenewal ? await renewLicenseAction(input) : await requestRxAction(input);
      if (result.ok) onSent(input.state, mode, priorExpired);
      else setRefusal(result.refusal);
    });
  }

  const formError = refusal && !refusal.field ? refusal.message : null;
  const uploading = upload === "uploading";

  return (
    <form
      onSubmit={onSubmit}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !pending) onCancel();
      }}
      aria-labelledby="rx-request-title"
      className="mt-4 rounded-lg border border-border bg-surface p-4 sm:p-5"
    >
      <h4 id="rx-request-title" ref={heading} tabIndex={-1} className="text-base font-semibold text-ink outline-none">
        {copy.title(name)}
      </h4>
      <p className="mt-1 text-pretty text-sm leading-relaxed text-ink-secondary">
        {copy.lead(name, defaults.number !== "", form.membershipApproved)}
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-6">
        {fixedState ? (
          <input type="hidden" name={RX_FIELDS.state} value={fixedState} />
        ) : (
          <Field
            field={RX_FIELDS.state}
            label="Prescriber license state"
            error={errorFor(RX_FIELDS.state)}
            className="sm:col-span-3"
          >
            <Select {...inputProps(RX_FIELDS.state, errorFor(RX_FIELDS.state))} defaultValue={defaults.state} required>
              <option value="">Select</option>
              {US_STATES.map((state) => {
                const why = taken.get(state.code);
                return (
                  <option key={state.code} value={state.code} disabled={why !== undefined}>
                    {why ? `${state.name} (${why})` : state.name}
                  </option>
                );
              })}
            </Select>
          </Field>
        )}
        <Field
          field={RX_FIELDS.number}
          label={fixedState ? `${name} license number` : "Prescriber license number"}
          error={errorFor(RX_FIELDS.number)}
          className={fixedState ? "sm:col-span-6" : "sm:col-span-3"}
        >
          <Input
            {...inputProps(RX_FIELDS.number, errorFor(RX_FIELDS.number))}
            defaultValue={defaults.number}
            autoComplete="off"
            maxLength={64}
            required
          />
        </Field>
        <Field
          field={RX_FIELDS.practitioner}
          label="Licensed practitioner's name"
          error={errorFor(RX_FIELDS.practitioner)}
          className="sm:col-span-6"
        >
          <Input
            {...inputProps(RX_FIELDS.practitioner, errorFor(RX_FIELDS.practitioner))}
            defaultValue={defaults.practitioner}
            autoComplete="off"
            maxLength={120}
            required
          />
        </Field>
        <Field
          field={RX_FIELDS.document}
          label={
            mode === "renew_current" || mode === "renew_again"
              ? "Copy of the renewed license"
              : mode === "update_renewal"
                ? documentOnFile && !removeOnFile
                  ? "New copy of the renewed license"
                  : "Copy of the renewed license"
                : documentOnFile
                  ? "New copy of the license"
                  : "Copy of the license"
          }
          optional
          className="sm:col-span-6"
        >
          {documentOnFile ? (
            mode === "update_renewal" && removeOnFile ? (
              <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-relaxed text-ink-secondary">
                <input type="hidden" name={RX_REMOVE_DOCUMENT} value="1" />
                <span>
                  <span className="font-medium text-ink">{documentOnFile}</span> will be removed when you save.
                </span>
                <button
                  type="button"
                  onClick={() => setRemoveOnFile(false)}
                  className="inline-flex min-h-11 items-center font-medium text-primary hover:underline sm:min-h-0"
                >
                  Keep file
                </button>
              </div>
            ) : (
              <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-relaxed text-ink-secondary">
                <span>
                  On file: <span className="font-medium text-ink">{documentOnFile}</span>. We keep it unless you change
                  the license number or choose a new file.
                </span>
                {mode === "update_renewal" ? (
                  <button
                    type="button"
                    onClick={() => setRemoveOnFile(true)}
                    className="inline-flex min-h-11 items-center font-medium text-primary hover:underline sm:min-h-0"
                  >
                    Remove file
                  </button>
                ) : null}
              </div>
            )
          ) : null}
          <LicenseDocumentInput
            id={fieldId(RX_FIELDS.document)}
            available={uploadsAvailable}
            emailWhen="after you send this request"
            error={errorFor(RX_FIELDS.document)}
            onStatusChange={onUploadChange}
          />
        </Field>
      </div>

      {formError ? (
        <p role="alert" className="mt-4 text-sm text-danger">
          {formError}
        </p>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || uploading}>
          {uploading ? "Finishing upload…" : pending ? "Sending…" : copy.submit}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function inputProps(field: string, error?: string) {
  const id = fieldId(field);
  return {
    id,
    name: field,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? `${id}-error` : undefined,
  };
}

function Field({
  field,
  label,
  error,
  optional,
  className,
  children,
}: {
  field: string;
  label: string;
  error?: string;
  optional?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const id = fieldId(field);
  return (
    <div className={className}>
      <label
        htmlFor={id}
        className="mb-1.5 flex items-baseline justify-between gap-3 text-sm font-medium text-ink"
      >
        <span>{label}</span>
        {optional ? <span className="font-normal text-muted">Optional</span> : null}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
