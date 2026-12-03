"use client";

import type { ShopperLicense } from "@ths/backend/licenses";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";

import { joinAction } from "@/app/actions/members";
import { LicenseDocumentInput } from "@/components/membership/license-document-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { US_STATES } from "@/lib/checkout/address";
import {
  REFERRAL_SOURCES,
  isReferralSource,
  referralKeepsDetail,
  type Member,
  type Refusal,
  type ReferralSource,
} from "@/lib/members/onboarding";
import {
  readSignupRx,
  RX_FIELDS,
  rxHeadline,
  SIGNUP_RX_CHOICE,
  signupRxPrompt,
  type SignupRxPrompt,
} from "@/lib/members/prescription";
import {
  clearBrowserSavedProducts,
  getBrowserSavedProducts,
  getServerBrowserSavedProducts,
  subscribeBrowserSavedProducts,
} from "@/lib/saved-products/browser-store";
import { cn } from "@/lib/utils";

type PracticeFormProps = {
  salespeople: ReadonlyArray<{ _id: string; name: string }>;
  /** Set when a member reopens the form to edit the practice their signup created. */
  editing: NonNullable<Member["signup"]> | null;
  defaultContactName?: string;
  declinedReason?: string | null;
  resubmit?: boolean;
  /** The practice's licenses, so an edit shows a request already on file instead of asking again. */
  licenses: ReadonlyArray<ShopperLicense>;
  /** Today on the business calendar, which decides whether an approval has expired. */
  today: string;
  /** Whether license documents can be uploaded. */
  uploadsAvailable: boolean;
};

type RxChoice = "no" | "yes";

const fieldId = (field: string) => `practice-${field.replace(".", "-")}`;

export function PracticeForm({
  salespeople,
  editing,
  defaultContactName,
  declinedReason,
  resubmit = false,
  licenses,
  today,
  uploadsAvailable,
}: PracticeFormProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [source, setSource] = useState<ReferralSource | "">(editing?.referral.source ?? "");
  const [contactName, setContactName] = useState(editing?.contactName ?? defaultContactName ?? "");
  const [licenseState, setLicenseState] = useState(editing?.licenseState ?? "");
  const [rxChoice, setRxChoice] = useState<RxChoice>("no");
  const [uploading, setUploading] = useState(false);
  const rxPrompt = signupRxPrompt(licenses, licenseState, today);
  /** Only a document the applicant still means to send holds the form. */
  const awaitingUpload = uploading && rxPrompt.kind === "ask" && rxChoice === "yes";
  const browserSaved = useSyncExternalStore(
    subscribeBrowserSavedProducts,
    getBrowserSavedProducts,
    getServerBrowserSavedProducts,
  );

  useEffect(() => {
    if (refusal?.field) document.getElementById(fieldId(refusal.field))?.focus();
  }, [refusal]);

  const errorFor = (field: string) => (refusal?.field === field ? refusal.message : undefined);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (field: string) => String(data.get(field) ?? "");
    const contactName = text("contactName");
    if (!contactName.trim()) {
      setRefusal({ code: "invalid_signup", field: "contactName", message: "Enter your name." });
      return;
    }
    const referralSource = text("referral.source");
    if (!isReferralSource(referralSource)) {
      setRefusal({ code: "invalid_signup", field: "referral.source", message: "Choose where you heard about us." });
      return;
    }
    const address2 = text("address.address2");
    const detail = text("referral.detail");
    const savedSkuIds = browserSaved.map((item) => item.skuId);
    const rx = readSignupRx(data);

    setRefusal(null);
    startTransition(async () => {
      const result = await joinAction({
        signup: {
          name: text("name"),
          contactName,
          licenseNumber: text("licenseNumber"),
          licenseState: text("licenseState"),
          phone: text("phone"),
          address: {
            address1: text("address.address1"),
            ...(address2.trim() ? { address2 } : {}),
            city: text("address.city"),
            state: text("address.state"),
            postcode: text("address.postcode"),
          },
          referral: {
            source: referralSource,
            ...(referralKeepsDetail(referralSource) && detail.trim() ? { detail } : {}),
          },
        },
        salespersonId: text("salespersonId") || null,
        savedSkuIds,
        ...(resubmit ? { resubmit: true } : {}),
        ...(rx ? { rx } : {}),
      });

      if (result.ok) {
        clearBrowserSavedProducts();
        if (editing) router.push("/account/practice");
        else router.push(result.value.saved > 0 ? `/welcome/products?brought=${result.value.saved}` : "/welcome/products");
        return;
      }
      if (result.refusal.code === "already_member") {
        router.push("/account");
        return;
      }
      setRefusal(result.refusal);
    });
  }

  const formError = refusal && !refusal.field ? refusal.message : null;

  return (
    <form onSubmit={onSubmit} className="space-y-10">
      {resubmit && declinedReason ? (
        <div
          role="status"
          className="rounded-lg border border-danger/30 bg-danger-subtle px-4 py-3 text-sm"
        >
          <p className="font-display font-semibold text-danger">Previous review note</p>
          <p className="mt-1 text-ink-secondary">{declinedReason}</p>
        </div>
      ) : null}

      {!editing && browserSaved.length > 0 ? (
        <p className="rounded-md border border-border bg-surface px-4 py-3 font-display text-sm text-ink-secondary">
          We&apos;ll bring your {browserSaved.length} saved{" "}
          {browserSaved.length === 1 ? "product" : "products"}.
        </p>
      ) : null}

      <Section title="Practice">
        <div className="grid gap-4 sm:grid-cols-6">
          <Field field="name" label="Practice name" error={errorFor("name")} className="sm:col-span-6">
            <Input
              {...inputProps("name", errorFor("name"))}
              defaultValue={editing?.name}
              autoComplete="organization"
              required
            />
          </Field>
          <Field field="contactName" label="Your name" error={errorFor("contactName")} className="sm:col-span-3">
            <Input
              {...inputProps("contactName", errorFor("contactName"))}
              defaultValue={editing?.contactName ?? defaultContactName ?? ""}
              onChange={(event) => setContactName(event.target.value)}
              autoComplete="name"
              maxLength={120}
              required
            />
          </Field>
          <Field field="phone" label="Phone" error={errorFor("phone")} className="sm:col-span-3">
            <Input
              {...inputProps("phone", errorFor("phone"))}
              defaultValue={editing?.phone}
              type="tel"
              autoComplete="tel"
              required
            />
          </Field>
          <Field
            field="licenseNumber"
            label="License number"
            error={errorFor("licenseNumber")}
            className="sm:col-span-3"
          >
            <Input
              {...inputProps("licenseNumber", errorFor("licenseNumber"))}
              defaultValue={editing?.licenseNumber}
              autoComplete="off"
              required
            />
          </Field>
          <Field
            field="licenseState"
            label="License state"
            error={errorFor("licenseState")}
            className="sm:col-span-3"
          >
            <StateSelect
              {...inputProps("licenseState", errorFor("licenseState"))}
              defaultValue={editing?.licenseState}
              onChange={(event) => setLicenseState(event.target.value)}
            />
          </Field>
        </div>
      </Section>

      <PrescriptionAccess
        prompt={rxPrompt}
        choice={rxChoice}
        onChoiceChange={setRxChoice}
        contactName={contactName}
        uploadsAvailable={uploadsAvailable}
        errorFor={errorFor}
        onUploadingChange={setUploading}
      />

      <Section title="Address">
        <div className="grid gap-4 sm:grid-cols-6">
          <Field
            field="address.address1"
            label="Street address"
            error={errorFor("address.address1")}
            className="sm:col-span-6"
          >
            <Input
              {...inputProps("address.address1", errorFor("address.address1"))}
              defaultValue={editing?.address.address1}
              autoComplete="address-line1"
              required
            />
          </Field>
          <Field field="address.address2" label="Suite or floor" optional className="sm:col-span-6">
            <Input
              {...inputProps("address.address2")}
              defaultValue={editing?.address.address2}
              autoComplete="address-line2"
            />
          </Field>
          <Field
            field="address.city"
            label="City"
            error={errorFor("address.city")}
            className="sm:col-span-6 md:col-span-2"
          >
            <Input
              {...inputProps("address.city", errorFor("address.city"))}
              defaultValue={editing?.address.city}
              autoComplete="address-level2"
              required
            />
          </Field>
          <Field
            field="address.state"
            label="State"
            error={errorFor("address.state")}
            className="sm:col-span-3 md:col-span-2"
          >
            <StateSelect
              {...inputProps("address.state", errorFor("address.state"))}
              defaultValue={editing?.address.state}
              autoComplete="address-level1"
            />
          </Field>
          <Field
            field="address.postcode"
            label="ZIP code"
            error={errorFor("address.postcode")}
            className="sm:col-span-3 md:col-span-2"
          >
            <Input
              {...inputProps("address.postcode", errorFor("address.postcode"))}
              defaultValue={editing?.address.postcode}
              autoComplete="postal-code"
              inputMode="numeric"
              required
            />
          </Field>
        </div>
      </Section>

      <Section title="How you found us">
        <div className="grid gap-4 sm:grid-cols-6">
          <Field
            field="referral.source"
            label="Where did you hear about Total Health Supply?"
            error={errorFor("referral.source")}
            className="sm:col-span-6"
          >
            <Select
              {...inputProps("referral.source", errorFor("referral.source"))}
              value={source}
              onChange={(event) => setSource(isReferralSource(event.target.value) ? event.target.value : "")}
              required
            >
              <option value="">Choose one</option>
              {REFERRAL_SOURCES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          {referralKeepsDetail(source) ? (
            <Field
              field="referral.detail"
              label={source === "event" ? "Which event?" : "Where was that?"}
              optional
              error={errorFor("referral.detail")}
              className="sm:col-span-6"
            >
              <Input
                {...inputProps("referral.detail", errorFor("referral.detail"))}
                defaultValue={editing?.referral.detail}
                maxLength={200}
              />
            </Field>
          ) : null}
          <Field
            field="salespersonId"
            label="Who on our sales team have you talked with?"
            className="sm:col-span-6"
          >
            <Select {...inputProps("salespersonId")} defaultValue={editing?.salespersonId ?? ""}>
              <option value="">No one yet</option>
              {salespeople.map((person) => (
                <option key={person._id} value={person._id}>
                  {person.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Section>

      {formError ? (
        <p role="alert" className="font-display text-sm text-danger">
          {formError}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-6">
        <Button type="submit" size="lg" disabled={pending || awaitingUpload}>
          {awaitingUpload
            ? "Finishing upload…"
            : pending
            ? "Saving…"
            : resubmit
              ? "Save & reapply for review"
              : editing
                ? "Save practice details"
                : "Continue"}
        </Button>
        {editing ? (
          <Link
            href="/account/practice"
            className="inline-flex h-12 items-center rounded-md px-4 font-display text-sm font-medium text-ink-secondary transition-colors hover:bg-surface hover:text-ink"
          >
            Cancel
          </Link>
        ) : (
          <p className="font-display text-xs text-muted">
            Membership is free. Our team reviews each practice.
          </p>
        )}
      </div>
    </form>
  );
}

/**
 * Asks whether the practice orders prescription products. On an edit, a
 * request or approval already on file for the license state shows instead.
 */
function PrescriptionAccess({
  prompt,
  choice,
  onChoiceChange,
  contactName,
  uploadsAvailable,
  errorFor,
  onUploadingChange,
}: {
  prompt: SignupRxPrompt;
  choice: RxChoice;
  onChoiceChange: (choice: RxChoice) => void;
  contactName: string;
  uploadsAvailable: boolean;
  errorFor: (field: string) => string | undefined;
  onUploadingChange: (uploading: boolean) => void;
}) {
  /** Null follows "Your name" until the applicant types a different practitioner. */
  const [practitioner, setPractitioner] = useState<string | null>(null);

  if (prompt.kind === "on_file") {
    return (
      <section aria-labelledby="practice-rx-title">
        <h2 id="practice-rx-title" className="font-display text-base font-semibold text-ink">
          Prescription access
        </h2>
        <div className="mt-4 rounded-lg border border-border bg-surface px-4 py-3 font-display text-sm">
          <p className="font-medium text-ink">{rxHeadline(prompt.license.state, prompt.review)}</p>
          <p className="mt-1 text-ink-secondary">
            Track it anytime under Account, then{" "}
            <Link href="/account/practice" className="font-medium text-primary hover:underline">
              Membership
            </Link>
            .
          </p>
        </div>
      </section>
    );
  }

  const previous = prompt.previous;
  return (
    <fieldset>
      <legend className="font-display text-base font-semibold text-ink">
        Will your practice order prescription products?
      </legend>
      <p className="mt-1 max-w-2xl text-pretty font-display text-sm leading-relaxed text-ink-secondary">
        State law requires us to verify a prescriber&apos;s license before we ship prescription products, and our
        team checks each one with the state board.
      </p>
      {previous ? (
        <div
          className={cn(
            "mt-4 rounded-lg border px-4 py-3 font-display text-sm",
            previous.status === "expired" ? "border-border bg-surface" : "border-danger/30 bg-danger-subtle",
          )}
        >
          <p className={cn("font-semibold", previous.status === "expired" ? "text-ink" : "text-danger")}>
            {rxHeadline(prompt.state, previous)}
          </p>
          {"reason" in previous ? <p className="mt-1 text-ink-secondary">{previous.reason}</p> : null}
          <p className="mt-1 text-ink-secondary">You can ask again below.</p>
        </div>
      ) : null}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <ChoiceCard
          value="no"
          checked={choice === "no"}
          onChange={onChoiceChange}
          title="General supplies only"
          body="Everything except prescription products. You can ask for prescription access later."
        />
        <ChoiceCard
          value="yes"
          checked={choice === "yes"}
          onChange={onChoiceChange}
          title="Yes, request prescription access"
          body="We verify the license above with the state board."
        />
      </div>
      <div hidden={choice !== "yes"} className="mt-5 grid gap-4 sm:grid-cols-6">
        <Field
          field={RX_FIELDS.practitioner}
          label="Licensed practitioner's name"
          error={errorFor(RX_FIELDS.practitioner)}
          className="sm:col-span-3"
        >
          <Input
            {...inputProps(RX_FIELDS.practitioner, errorFor(RX_FIELDS.practitioner))}
            value={practitioner ?? contactName}
            onChange={(event) => setPractitioner(event.target.value)}
            autoComplete="off"
            maxLength={120}
            required={choice === "yes"}
          />
        </Field>
        <Field
          field={RX_FIELDS.document}
          label="Copy of the license"
          optional
          className="sm:col-span-6"
        >
          <LicenseDocumentInput
            id={fieldId(RX_FIELDS.document)}
            available={uploadsAvailable}
            emailWhen="after you apply"
            error={errorFor(RX_FIELDS.document)}
            onUploadingChange={onUploadingChange}
          />
        </Field>
      </div>
    </fieldset>
  );
}

function ChoiceCard({
  value,
  checked,
  onChange,
  title,
  body,
}: {
  value: RxChoice;
  checked: boolean;
  onChange: (value: RxChoice) => void;
  title: string;
  body: string;
}) {
  return (
    <label
      className={cn(
        "flex min-h-20 cursor-pointer gap-3 rounded-lg border bg-bg px-4 py-4 font-display transition-colors",
        "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/30",
        checked ? "border-primary bg-primary-subtle/50" : "border-border hover:border-border-strong",
      )}
    >
      <input
        type="radio"
        name={SIGNUP_RX_CHOICE}
        value={value}
        checked={checked}
        onChange={() => onChange(value)}
        className="mt-0.5 size-4 shrink-0 accent-primary"
      />
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-ink">{title}</span>
        <span className="mt-1 block text-sm leading-relaxed text-ink-secondary">{body}</span>
      </span>
    </label>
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

function StateSelect({ defaultValue, ...props }: React.ComponentProps<typeof Select>) {
  return (
    <Select {...props} defaultValue={defaultValue ?? ""} required>
      <option value="">Select</option>
      {US_STATES.map((state) => (
        <option key={state.code} value={state.code}>
          {state.name}
        </option>
      ))}
    </Select>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="font-display text-base font-semibold text-ink">{title}</legend>
      <div className="mt-4">{children}</div>
    </fieldset>
  );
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
        className="mb-1.5 flex items-baseline justify-between gap-3 font-display text-sm font-medium text-ink"
      >
        <span>{label}</span>
        {optional ? <span className="font-normal text-muted">Optional</span> : null}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 font-display text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
