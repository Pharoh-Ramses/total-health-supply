"use client";

import type { ShopperLicense } from "@ths/backend/licenses";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";

import { joinAction } from "@/app/actions/members";
import { LicenseDocumentInput, type UploadStatus } from "@/components/membership/license-document-input";
import { RxLicenseRow } from "@/components/membership/prescription-access";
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
  isHeldRenewal,
  listStates,
  readSignupResume,
  readSignupRx,
  SIGNUP_RX_CHOICE,
  SIGNUP_RX_FIELDS,
  SIGNUP_RX_RESUME,
  signupRxPrompt,
  stateName,
  UPLOAD_FAILED_REFUSAL,
  type Membership,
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
  /** Where the practice's membership stands. A new applicant reads as pending. */
  membership: Membership;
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
  membership,
  today,
  uploadsAvailable,
}: PracticeFormProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [source, setSource] = useState<ReferralSource | "">(editing?.referral.source ?? "");
  const [contactName, setContactName] = useState(editing?.contactName ?? defaultContactName ?? "");
  const [licenseState, setLicenseState] = useState(editing?.licenseState ?? "");
  const [licenseNumber, setLicenseNumber] = useState(editing?.licenseNumber ?? "");
  const rxPrompt = signupRxPrompt(licenses, membership, today);
  const [rxChoice, setRxChoice] = useState<RxChoice>(rxPrompt.kind === "ask" && rxPrompt.resume ? "yes" : "no");
  const [upload, setUpload] = useState<UploadStatus>("none");
  /** A retried or removed file clears the hold that the failed upload put on the form. */
  const onUploadChange = (status: UploadStatus) => {
    setUpload(status);
    if (status !== "failed") setRefusal((current) => (current?.code === "upload_failed" ? null : current));
  };
  /** Only a document the applicant still means to send holds the form. */
  const sendingRx = rxPrompt.kind === "ask" && rxChoice === "yes";
  const awaitingUpload = sendingRx && upload === "uploading";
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
    if (sendingRx && upload === "failed") {
      setRefusal({ code: "upload_failed", field: SIGNUP_RX_FIELDS.document, message: UPLOAD_FAILED_REFUSAL });
      return;
    }
    const address2 = text("address.address2");
    const detail = text("referral.detail");
    const savedSkuIds = browserSaved.map((item) => item.skuId);
    const rx = readSignupRx(data);
    const resume = readSignupResume(data);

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
        ...(resume.length > 0 ? { resume } : {}),
      });

      if (result.ok) {
        clearBrowserSavedProducts();
        // The receipt on the next page scrolls itself to the top and takes focus.
        if (resubmit) router.push("/account/practice?applied=1", { scroll: false });
        else if (editing) router.push("/account/practice");
        else {
          const brought = result.value.saved > 0 ? `&brought=${result.value.saved}` : "";
          router.push(`/welcome/products?applied=1${brought}`, { scroll: false });
        }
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
          <p className="font-display font-semibold text-danger">Note from our team</p>
          <p className="mt-1 font-display text-ink">{declinedReason}</p>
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
            label="Practice license number"
            error={errorFor("licenseNumber")}
            className="sm:col-span-3"
          >
            <Input
              {...inputProps("licenseNumber", errorFor("licenseNumber"), LICENSE_HINT)}
              defaultValue={editing?.licenseNumber}
              onChange={(event) => setLicenseNumber(event.target.value)}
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
              {...inputProps("licenseState", errorFor("licenseState"), LICENSE_HINT)}
              defaultValue={editing?.licenseState}
              onChange={(event) => setLicenseState(event.target.value)}
            />
          </Field>
          <p id={LICENSE_HINT} className="-mt-2 font-display text-xs leading-relaxed text-muted sm:col-span-6">
            The state license your practice operates under. We check it to approve your membership.
          </p>
        </div>
      </Section>

      <PrescriptionAccess
        prompt={rxPrompt}
        choice={rxChoice}
        onChoiceChange={setRxChoice}
        practice={{ contactName, licenseState, licenseNumber }}
        uploadsAvailable={uploadsAvailable}
        errorFor={errorFor}
        onUploadChange={onUploadChange}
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
                : "Submit application"}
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
            Next, save the products you buy so we can price them.
          </p>
        )}
      </div>
    </form>
  );
}

/**
 * Asks whether the practice orders prescription products, and which license
 * to verify. That license starts as the practice license and follows it until
 * the applicant changes it. A request or approval on file shows instead.
 */
function PrescriptionAccess({
  prompt,
  choice,
  onChoiceChange,
  practice,
  uploadsAvailable,
  errorFor,
  onUploadChange,
}: {
  prompt: SignupRxPrompt;
  choice: RxChoice;
  onChoiceChange: (choice: RxChoice) => void;
  practice: { contactName: string; licenseState: string; licenseNumber: string };
  uploadsAvailable: boolean;
  errorFor: (field: string) => string | undefined;
  onUploadChange: (status: UploadStatus) => void;
}) {
  const heldByState = new Map(
    prompt.held.filter((license) => !isHeldRenewal(license)).map((license) => [license.state, license]),
  );
  const heldRenewals = new Map(
    prompt.held
      .filter(isHeldRenewal)
      .map((license) => [license.state, `${stateName(license.state)} (held renewal — resume below)`]),
  );
  const firstHeld = prompt.kind === "ask" ? prompt.held.find((license) => !isHeldRenewal(license)) : undefined;
  const initial = prompt.kind === "ask" ? (firstHeld ?? prompt.previous?.license) : undefined;
  /** Each null follows the practice field until the applicant types something else. */
  const [practitioner, setPractitioner] = useState<string | null>(initial?.practitioner ?? null);
  const [state, setState] = useState<string | null>(initial?.state ?? null);
  const [number, setNumber] = useState<string | null>(initial?.number ?? null);
  const [drafts, setDrafts] = useState<Record<string, { number: string; practitioner?: string }>>(() => {
    const seed: Record<string, { number: string; practitioner?: string }> = {};
    for (const license of prompt.held) {
      if (!isHeldRenewal(license)) {
        seed[license.state] = { number: license.number, practitioner: license.practitioner ?? undefined };
      }
    }
    if (prompt.kind === "ask" && prompt.previous?.license && !(prompt.previous.license.state in seed)) {
      seed[prompt.previous.license.state] = {
        number: prompt.previous.license.number,
        practitioner: prompt.previous.license.practitioner ?? undefined,
      };
    }
    return seed;
  });
  const [uploadKey, setUploadKey] = useState(0);
  const [checkedResume, setCheckedResume] = useState<ReadonlySet<string>>(
    () => new Set(prompt.held.map((license) => license.state)),
  );

  function handleStateChange(nextState: string) {
    const prevState = state ?? practice.licenseState;
    const prevNumber = number ?? practice.licenseNumber;
    const prevPractitioner = practitioner ?? practice.contactName;
    if (prevState !== nextState) {
      const updatedDrafts =
        prevState !== ""
          ? { ...drafts, [prevState]: { number: prevNumber, practitioner: prevPractitioner } }
          : drafts;
      if (prevState !== "") setDrafts(updatedDrafts);
      if (nextState in updatedDrafts) {
        setNumber(updatedDrafts[nextState].number);
        if (updatedDrafts[nextState].practitioner !== undefined) {
          setPractitioner(updatedDrafts[nextState].practitioner);
        }
      } else if (prompt.held.length === 0 && prompt.kind === "ask" && !prompt.previous && nextState === practice.licenseState) {
        setNumber(null);
      } else if (prevState !== "" || nextState !== "") {
        // Switching to a different issuing state starts with a fresh number and clears any prior-state upload.
        setNumber("");
      }
      if (prevState !== "") setUploadKey((k) => k + 1);
    }
    setState(nextState);
  }

  function toggleResume(code: string, checked: boolean) {
    setCheckedResume((current) => {
      const next = new Set(current);
      if (checked) next.add(code);
      else next.delete(code);
      return next;
    });
  }

  function heldMeta(license: ShopperLicense) {
    if (isHeldRenewal(license) && license.renewal) {
      return {
        isRenewal: true,
        summary: [
          `License ${license.renewal.number}`,
          license.renewal.practitioner,
          license.renewal.document?.name,
        ]
          .filter(Boolean)
          .join(" · "),
      };
    }
    return {
      isRenewal: false,
      summary: [`License ${license.number}`, license.practitioner, license.document?.name]
        .filter(Boolean)
        .join(" · "),
    };
  }

  if (prompt.kind === "on_file") {
    return (
      <section aria-labelledby="practice-rx-title">
        <h2 id="practice-rx-title" className="font-display text-base font-semibold text-ink">
          Prescription access
        </h2>
        {prompt.rows.length > 0 ? (
          <ul className="mt-4 space-y-2 font-display">
            {prompt.rows.map((row) => (
              <RxLicenseRow key={row.license.state} row={row} />
            ))}
          </ul>
        ) : null}
        {prompt.held.length > 0 ? (
          <div className="mt-4 rounded-lg border border-border bg-surface p-4 sm:p-5">
            <p className="font-display text-sm font-semibold text-ink">Held prescription requests</p>
            <p className="mt-1 font-display text-xs leading-relaxed text-ink-secondary">
              {prompt.rows.length === 0
                ? `Your earlier ${listStates(prompt.held.map((license) => license.state))} ${prompt.held.length === 1 ? "approval has" : "approvals have"} expired. Leave ${prompt.held.length === 1 ? "this box" : "these boxes"} checked to reopen your ${prompt.held.length === 1 ? "renewal" : "renewals"} when you reapply, or uncheck to leave ${prompt.held.length === 1 ? "it" : "them"} closed.`
                : "Select the requests you want to reopen when you reapply."}
            </p>
            <ul className="mt-3 space-y-2">
              {prompt.held.map((license) => {
                const { isRenewal, summary } = heldMeta(license);
                return (
                  <li key={license.state}>
                    <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border bg-bg px-3.5 py-2.5 font-display">
                      <input
                        type="checkbox"
                        name={SIGNUP_RX_RESUME}
                        value={license.state}
                        checked={checkedResume.has(license.state)}
                        onChange={(event) => toggleResume(license.state, event.target.checked)}
                        className="mt-0.5 size-4 shrink-0 accent-primary"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-ink">
                          Reopen {stateName(license.state)}
                          {isRenewal ? " renewal" : ""}
                        </span>
                        <span className="mt-0.5 block break-words text-xs text-muted">{summary}</span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
        <p className="mt-3 font-display text-sm text-ink-secondary">
          Track it anytime on your{" "}
          <Link href="/account/practice" className="font-medium text-primary hover:underline">
            Membership page
          </Link>
          .
        </p>
      </section>
    );
  }

  const currentState = state ?? practice.licenseState;
  const currentNumber = number ?? practice.licenseNumber;
  const activeHeld = heldByState.get(currentState);
  const fileRecord =
    activeHeld ??
    (prompt.previous?.license.state === currentState ? prompt.previous.license : undefined);
  const heldStates = prompt.held.map((license) => license.state);
  const resumableHeld = prompt.held.filter((license) => license !== activeHeld);
  const resumingHeld = prompt.held
    .filter(
      (license) =>
        (!isHeldRenewal(license) && currentState === license.state) ||
        (checkedResume.has(license.state) && (isHeldRenewal(license) || currentState !== license.state)),
    )
    .map((license) => license.state);
  const uncheckedHeld = heldStates.filter((code) => !resumingHeld.includes(code));
  const showFileOnRecord =
    Boolean(fileRecord?.document) &&
    currentState === fileRecord?.state &&
    currentNumber.trim() === fileRecord?.number;

  return (
    <fieldset>
      <legend className="font-display text-base font-semibold text-ink">
        Will your practice order prescription products?
      </legend>
      <p className="mt-1 max-w-2xl text-pretty font-display text-sm leading-relaxed text-ink-secondary">
        State law requires us to verify a prescriber&apos;s license before we ship prescription products, and our
        team checks each one with the state board.
      </p>
      {prompt.held.length > 0 ? (
        <p className="mt-3 rounded-lg border border-border bg-surface px-4 py-3 font-display text-sm leading-relaxed text-ink-secondary">
          {choice === "no"
            ? `Choosing General supplies only closes your ${listStates(heldStates)} ${heldStates.length === 1 ? "request" : "requests"}. You can ask again anytime from your Membership page.`
            : resumingHeld.length === 0
              ? `Your held ${listStates(heldStates)} ${heldStates.length === 1 ? "request stays" : "requests stay"} closed while we review your new ${stateName(currentState)} request.`
              : uncheckedHeld.length === 0
                ? `${listStates(resumingHeld)} ${resumingHeld.length === 1 ? "goes" : "go"} back into review when you reapply.`
                : `${listStates(resumingHeld)} ${resumingHeld.length === 1 ? "goes" : "go"} back into review when you reapply. ${listStates(uncheckedHeld)} ${uncheckedHeld.length === 1 ? "stays" : "stay"} closed.`}
        </p>
      ) : prompt.previous ? (
        <div className="mt-4 font-display">
          <ul>
            <RxLicenseRow row={prompt.previous} />
          </ul>
          <p className="mt-2 text-sm text-ink-secondary">You can ask again below.</p>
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
          body="We verify the prescriber's license with the state board."
        />
      </div>
      <div hidden={choice !== "yes"} className="mt-4 rounded-lg border border-border bg-surface p-4 sm:p-5">
        <p className="font-display text-sm font-semibold text-ink">The license we verify</p>
        <p className="mt-1 max-w-2xl text-pretty font-display text-sm leading-relaxed text-ink-secondary">
          {activeHeld
            ? `This is your held ${stateName(activeHeld.state)} request. Change it if the prescriber's license has changed.`
            : firstHeld
              ? currentState
                ? `Enter the prescriber's license for ${stateName(currentState)}. Your held ${listStates(heldStates)} ${heldStates.length === 1 ? "request is" : "requests are"} listed under Also resume below.`
                : `Choose a state and enter the prescriber's license. Your held ${listStates(heldStates)} ${heldStates.length === 1 ? "request is" : "requests are"} listed under Also resume below.`
              : prompt.previous && currentState === prompt.previous.license.state
                ? "Your earlier request is filled in below. Update it if anything changed."
                : prompt.previous
                  ? "Enter the prescriber's license below."
                  : "It starts as your practice license. Change it if the prescriber's license is different."}
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-6">
          <Field
            field={SIGNUP_RX_FIELDS.practitioner}
            label="Licensed practitioner's name"
            error={errorFor(SIGNUP_RX_FIELDS.practitioner)}
            className="sm:col-span-6"
          >
            <Input
              {...inputProps(SIGNUP_RX_FIELDS.practitioner, errorFor(SIGNUP_RX_FIELDS.practitioner))}
              value={practitioner ?? practice.contactName}
              onChange={(event) => setPractitioner(event.target.value)}
              autoComplete="off"
              maxLength={120}
              required={choice === "yes"}
            />
          </Field>
          <Field
            field={SIGNUP_RX_FIELDS.state}
            label="Prescriber license state"
            error={errorFor(SIGNUP_RX_FIELDS.state)}
            className="sm:col-span-3"
          >
            <StateSelect
              {...inputProps(SIGNUP_RX_FIELDS.state, errorFor(SIGNUP_RX_FIELDS.state))}
              value={state ?? practice.licenseState}
              onChange={(event) => handleStateChange(event.target.value)}
              disabledOptions={heldRenewals}
              required={choice === "yes"}
            />
          </Field>
          <Field
            field={SIGNUP_RX_FIELDS.number}
            label="Prescriber license number"
            error={errorFor(SIGNUP_RX_FIELDS.number)}
            className="sm:col-span-3"
          >
            <Input
              {...inputProps(SIGNUP_RX_FIELDS.number, errorFor(SIGNUP_RX_FIELDS.number))}
              value={number ?? practice.licenseNumber}
              onChange={(event) => setNumber(event.target.value)}
              autoComplete="off"
              maxLength={64}
              required={choice === "yes"}
            />
          </Field>
          <Field
            field={SIGNUP_RX_FIELDS.document}
            label={showFileOnRecord ? "New copy of the license" : "Copy of the license"}
            optional
            className="sm:col-span-6"
          >
            {showFileOnRecord && fileRecord?.document ? (
              <p className="mb-2 font-display text-xs leading-relaxed text-ink-secondary">
                On file: <span className="font-medium text-ink">{fileRecord.document.name}</span>. We keep it unless you
                change the license or choose a new file.
              </p>
            ) : null}
            <LicenseDocumentInput
              key={uploadKey}
              id={fieldId(SIGNUP_RX_FIELDS.document)}
              available={uploadsAvailable}
              emailWhen="after you apply"
              error={errorFor(SIGNUP_RX_FIELDS.document)}
              onStatusChange={onUploadChange}
            />
          </Field>
        </div>
        {resumableHeld.length > 0 ? (
          <div className="mt-5 border-t border-border pt-4">
            <p className="font-display text-sm font-semibold text-ink">Also resume</p>
            <p className="mt-1 font-display text-xs leading-relaxed text-ink-secondary">
              Select the requests you want to reopen when you reapply.
            </p>
            <ul className="mt-3 space-y-2">
              {resumableHeld.map((license) => {
                const sameAsEditable = currentState === license.state;
                const { isRenewal, summary } = heldMeta(license);
                return (
                  <li key={license.state}>
                    <label
                      className={cn(
                        "flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border bg-bg px-3.5 py-2.5 font-display",
                        sameAsEditable && "opacity-60",
                      )}
                    >
                      <input
                        type="checkbox"
                        name={SIGNUP_RX_RESUME}
                        value={license.state}
                        checked={checkedResume.has(license.state)}
                        onChange={(event) => toggleResume(license.state, event.target.checked)}
                        disabled={choice !== "yes" || sameAsEditable}
                        className="mt-0.5 size-4 shrink-0 accent-primary"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-ink">
                          Also resume {stateName(license.state)}
                          {isRenewal ? " renewal" : ""}
                        </span>
                        <span className="mt-0.5 block break-words text-xs text-muted">{summary}</span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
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

const LICENSE_HINT = "practice-license-hint";

function inputProps(field: string, error?: string, hint?: string) {
  const id = fieldId(field);
  const describedBy = [hint, error ? `${id}-error` : undefined].filter(Boolean).join(" ");
  return {
    id,
    name: field,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy || undefined,
  };
}

/** A US state picker. Uncontrolled unless given a `value`. */
function StateSelect({
  defaultValue,
  value,
  required = true,
  disabledOptions,
  ...props
}: React.ComponentProps<typeof Select> & { disabledOptions?: ReadonlyMap<string, string> }) {
  return (
    <Select
      {...props}
      {...(value === undefined ? { defaultValue: defaultValue ?? "" } : { value })}
      required={required}
    >
      <option value="">Select</option>
      {US_STATES.map((state) => {
        const disabledLabel = disabledOptions?.get(state.code);
        return (
          <option key={state.code} value={state.code} disabled={Boolean(disabledLabel)}>
            {disabledLabel ?? state.name}
          </option>
        );
      })}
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
