"use client";

import type { RxStanding, ShopperLicense } from "@ths/backend/licenses";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";

import { requestRxAction } from "@/app/actions/members";
import { AccountIcon } from "@/components/account/account-icon";
import { LicenseDocumentInput } from "@/components/membership/license-document-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { US_STATES } from "@/lib/checkout/address";
import type { Refusal } from "@/lib/members/onboarding";
import { readRxRequest, RX_FIELDS, rxHeadline, rxReview, stateName } from "@/lib/members/prescription";
import { cn } from "@/lib/utils";

/** What the request form starts with: the practice's own license and contact, or a closed license to ask again for. */
export type RxRequestDefaults = { state: string; number: string; practitioner: string };

type PrescriptionAccessProps = {
  licenses: ReadonlyArray<ShopperLicense>;
  todo: RxStanding["todo"];
  today: string;
  email: string;
  /** False while the membership is declined: the backend takes no request until the practice reapplies. */
  canRequest: boolean;
  canReapply: boolean;
  uploadsAvailable: boolean;
  defaults: RxRequestDefaults;
};

/** Prescription access per state, with an inline form to ask for it. */
export function PrescriptionAccess({
  licenses,
  todo,
  today,
  email,
  canRequest,
  canReapply,
  uploadsAvailable,
  defaults,
}: PrescriptionAccessProps) {
  const [form, setForm] = useState<RxRequestDefaults | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLParagraphElement>(null);

  const rows = licenses.map((license) => ({ license, review: rxReview(license, today) }));
  const approved = new Set(rows.flatMap((row) => (row.review.status === "verified" ? [row.license.state] : [])));

  function open(values: RxRequestDefaults) {
    setSent(null);
    setForm(values);
  }

  function close() {
    setForm(null);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  function done(state: string) {
    setForm(null);
    setSent(state);
    requestAnimationFrame(() => status.current?.focus());
  }

  return (
    <div>
      {rows.length > 0 ? (
        <ul className="space-y-2">
          {rows.map(({ license, review }) => {
            const closed = review.status !== "requested" && review.status !== "verified";
            return (
              <li key={license.state} className="rounded-lg border border-border bg-bg px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                  <div className="min-w-0">
                    <p className="font-medium text-ink">{rxHeadline(license.state, review)}</p>
                    <p className="mt-0.5 break-words text-xs text-muted">
                      {[`License ${license.number}`, license.practitioner, license.document?.name]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {"reason" in review ? (
                      <p className="mt-2 rounded-md bg-surface px-3 py-2 text-sm text-ink">{review.reason}</p>
                    ) : null}
                  </div>
                  {closed && canRequest && !form ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        open({
                          state: license.state,
                          number: license.number,
                          practitioner: license.practitioner ?? defaults.practitioner,
                        })
                      }
                    >
                      Request again<span className="sr-only"> for {stateName(license.state)}</span>
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : todo === "add_license" ? (
        <p>
          Your practice has ordered prescription products before, but we have no license on file. Add it so we can
          verify it with the state board.
        </p>
      ) : (
        <p>Not requested. Ask for it if your practice orders prescription products.</p>
      )}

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
              {`Request sent for ${stateName(sent)}. We'll verify the license with the state board and email ${email} when it's done.`}
            </span>
          </>
        ) : null}
      </p>

      {!canRequest ? (
        <p className="mt-3">
          {canReapply
            ? "To ask for prescription access, update your details and reapply. The form asks about it."
            : "Prescription access opens again once the practice reapplies."}
        </p>
      ) : form ? (
        <RxRequestForm
          defaults={form}
          approved={approved}
          uploadsAvailable={uploadsAvailable}
          onCancel={close}
          onSent={done}
        />
      ) : (
        <Button
          ref={trigger}
          type="button"
          variant={rows.length > 0 ? "secondary" : "primary"}
          className="mt-3"
          onClick={() => open(rows.length > 0 ? { ...defaults, state: "", number: "" } : defaults)}
        >
          {rows.length > 0
            ? "Request for another state"
            : todo === "add_license"
              ? "Add your license"
              : "Request prescription access"}
        </Button>
      )}
    </div>
  );
}

const fieldId = (field: string) => `rx-request-${field.replace(".", "-")}`;

function RxRequestForm({
  defaults,
  approved,
  uploadsAvailable,
  onCancel,
  onSent,
}: {
  defaults: RxRequestDefaults;
  /** States with a current approval, which take no new request. */
  approved: ReadonlySet<string>;
  uploadsAvailable: boolean;
  onCancel: () => void;
  onSent: (state: string) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [uploading, setUploading] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    if (refusal?.field) document.getElementById(fieldId(refusal.field))?.focus();
  }, [refusal]);

  const errorFor = (field: string) => (refusal?.field === field ? refusal.message : undefined);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = readRxRequest(new FormData(event.currentTarget));
    setRefusal(null);
    startTransition(async () => {
      const result = await requestRxAction(input);
      if (result.ok) onSent(input.state);
      else setRefusal(result.refusal);
    });
  }

  const formError = refusal && !refusal.field ? refusal.message : null;

  return (
    <form
      onSubmit={onSubmit}
      aria-labelledby="rx-request-title"
      className="mt-4 rounded-lg border border-border bg-surface p-4 sm:p-5"
    >
      <h4 id="rx-request-title" ref={heading} tabIndex={-1} className="text-base font-semibold text-ink outline-none">
        Request prescription access
      </h4>
      <p className="mt-1 text-pretty text-sm leading-relaxed text-ink-secondary">
        State law requires us to verify a prescriber&apos;s license before we ship prescription products, and our team
        checks each one with the state board.
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-6">
        <Field field={RX_FIELDS.state} label="License state" error={errorFor(RX_FIELDS.state)} className="sm:col-span-3">
          <Select {...inputProps(RX_FIELDS.state, errorFor(RX_FIELDS.state))} defaultValue={defaults.state} required>
            <option value="">Select</option>
            {US_STATES.map((state) => (
              <option key={state.code} value={state.code} disabled={approved.has(state.code)}>
                {approved.has(state.code) ? `${state.name} (approved)` : state.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          field={RX_FIELDS.number}
          label="License number"
          error={errorFor(RX_FIELDS.number)}
          className="sm:col-span-3"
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
        <Field field={RX_FIELDS.document} label="Copy of the license" optional className="sm:col-span-6">
          <LicenseDocumentInput
            id={fieldId(RX_FIELDS.document)}
            available={uploadsAvailable}
            emailWhen="after you send this request"
            error={errorFor(RX_FIELDS.document)}
            onUploadingChange={setUploading}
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
          {uploading ? "Finishing upload…" : pending ? "Sending…" : "Send request"}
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
    className: cn(error && "border-danger focus:border-danger focus:ring-danger/20"),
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
