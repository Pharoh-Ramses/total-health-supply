"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  BUSINESS_LEGAL_FORMS,
  LEGAL_FORM_LABELS,
  type BusinessLegalForm,
} from "@ths/backend/intake";

import { AppAnchor } from "@/components/app-anchor";
import { IntakeHoneypot } from "@/components/intake/honeypot";
import { IntakeStatus } from "@/components/intake/intake-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { postIntake, type IntakeIdentity, type PostedIntake } from "@/lib/post-intake";

type TradeReferenceRow = {
  companyName: string;
  contactName: string;
  phone: string;
  accountSince: string;
  creditLimit: string;
};

const emptyTradeReference = (): TradeReferenceRow => ({
  companyName: "",
  contactName: "",
  phone: "",
  accountSince: "",
  creditLimit: "",
});

export function CreditApplicationForm({
  sourcePath,
  campaign,
}: {
  sourcePath?: string;
  campaign?: string;
}) {
  const prefix = useId();
  const [businessName, setBusinessName] = useState("");
  const [businessType, setBusinessType] = useState("");
  const [legalForm, setLegalForm] = useState<"" | BusinessLegalForm>("");
  const [inBusinessSince, setInBusinessSince] = useState("");
  const [parentCompany, setParentCompany] = useState("");
  const [requestedCreditLimit, setRequestedCreditLimit] = useState("");

  const [street, setStreet] = useState("");
  const [suite, setSuite] = useState("");
  const [city, setCity] = useState("");
  const [stateRegion, setStateRegion] = useState("");
  const [postalCode, setPostalCode] = useState("");

  const [applicantName, setApplicantName] = useState("");
  const [applicantTitle, setApplicantTitle] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  const [principalName, setPrincipalName] = useState("");
  const [principalTitle, setPrincipalTitle] = useState("");
  const [principalPhone, setPrincipalPhone] = useState("");

  const [bankInstitutionName, setBankInstitutionName] = useState("");
  const [bankCityState, setBankCityState] = useState("");
  const [bankPhone, setBankPhone] = useState("");

  const [tradeReferences, setTradeReferences] = useState<TradeReferenceRow[]>([
    emptyTradeReference(),
  ]);

  const [notes, setNotes] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);

  const [website, setWebsite] = useState("");
  const [identity, setIdentity] = useState<IntakeIdentity>({
    attemptId: null,
    canonical: null,
  });
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<PostedIntake | null>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    alertRef.current?.focus();
  }, [result]);

  function updateTradeReference(index: number, patch: Partial<TradeReferenceRow>) {
    setTradeReferences((current) =>
      current.map((entry, entryIndex) =>
        entryIndex === index ? { ...entry, ...patch } : entry,
      ),
    );
  }

  function resetForm() {
    setBusinessName("");
    setBusinessType("");
    setLegalForm("");
    setInBusinessSince("");
    setParentCompany("");
    setRequestedCreditLimit("");
    setStreet("");
    setSuite("");
    setCity("");
    setStateRegion("");
    setPostalCode("");
    setApplicantName("");
    setApplicantTitle("");
    setEmail("");
    setPhone("");
    setPrincipalName("");
    setPrincipalTitle("");
    setPrincipalPhone("");
    setBankInstitutionName("");
    setBankCityState("");
    setBankPhone("");
    setTradeReferences([emptyTradeReference()]);
    setNotes("");
    setTermsAccepted(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);

    const address: Record<string, unknown> = {
      street,
      city,
      state: stateRegion,
      postalCode,
    };
    if (suite.trim()) address.suite = suite;

    const bankReference: Record<string, unknown> = {
      institutionName: bankInstitutionName,
    };
    if (bankCityState.trim()) bankReference.cityState = bankCityState;
    if (bankPhone.trim()) bankReference.phone = bankPhone;

    const formattedTradeRefs = tradeReferences.map((entry) => {
      const reference: Record<string, unknown> = {
        companyName: entry.companyName,
        phone: entry.phone,
      };
      if (entry.contactName.trim()) reference.contactName = entry.contactName;
      if (entry.accountSince.trim()) reference.accountSince = entry.accountSince;
      if (entry.creditLimit.trim()) reference.creditLimit = entry.creditLimit;
      return reference;
    });

    const intake: Record<string, unknown> = {
      kind: "credit_application",
      businessName,
      businessType,
      legalForm,
      inBusinessSince,
      address,
      applicantName,
      applicantTitle,
      email,
      phone,
      bankReference,
      tradeReferences: formattedTradeRefs,
      termsAccepted,
    };

    if (parentCompany.trim()) intake.parentCompany = parentCompany;
    if (requestedCreditLimit.trim()) intake.requestedCreditLimit = requestedCreditLimit;
    if (principalName.trim()) intake.principalName = principalName;
    if (principalTitle.trim()) intake.principalTitle = principalTitle;
    if (principalPhone.trim()) intake.principalPhone = principalPhone;
    if (notes.trim()) intake.notes = notes;
    if (sourcePath?.trim()) intake.sourcePath = sourcePath.trim();
    if (campaign?.trim()) intake.campaign = campaign.trim();

    const posted = await postIntake(intake, identity, website);
    setIdentity(posted.identity);
    setResult(posted);
    if (posted.ok) {
      resetForm();
    }
    setPending(false);
  }

  if (result?.ok) {
    return <IntakeStatus ref={alertRef} tone="recorded" message={result.message} />;
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      <div className="rounded-lg border border-border bg-surface p-4 text-pretty text-sm text-ink-secondary">
        Submitting this application requests credit review. It does not approve credit terms or
        authorize unpaid shipments. Do not enter bank account numbers or Tax IDs here. Our credit
        team collects your TIN and Articles of Organization directly during verification.
      </div>

      <fieldset className="space-y-5">
        <legend className="font-display text-lg font-semibold text-ink">
          1. Business information
        </legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Legal business name" id={`${prefix}-business-name`} required>
            <Input
              id={`${prefix}-business-name`}
              name="businessName"
              autoComplete="organization"
              maxLength={120}
              required
              disabled={pending}
              value={businessName}
              onChange={(event) => setBusinessName(event.target.value)}
            />
          </Field>
          <Field label="Business type" id={`${prefix}-business-type`} required>
            <Input
              id={`${prefix}-business-type`}
              name="businessType"
              placeholder="Medical clinic, pharmacy, surgery center"
              maxLength={120}
              required
              disabled={pending}
              value={businessType}
              onChange={(event) => setBusinessType(event.target.value)}
            />
          </Field>
          <Field label="Legal form" id={`${prefix}-legal-form`} required>
            <Select
              id={`${prefix}-legal-form`}
              name="legalForm"
              required
              disabled={pending}
              value={legalForm}
              onChange={(event) =>
                setLegalForm(event.target.value as "" | BusinessLegalForm)
              }
            >
              <option value="" disabled>
                Select legal form
              </option>
              {BUSINESS_LEGAL_FORMS.map((formKind) => (
                <option key={formKind} value={formKind}>
                  {LEGAL_FORM_LABELS[formKind]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="In business since (year)" id={`${prefix}-in-business-since`} required>
            <Input
              id={`${prefix}-in-business-since`}
              name="inBusinessSince"
              inputMode="numeric"
              maxLength={4}
              pattern="[12][0-9]{3}"
              placeholder="2018"
              required
              disabled={pending}
              value={inBusinessSince}
              onChange={(event) => setInBusinessSince(event.target.value)}
            />
          </Field>
          <Field label="Parent company" id={`${prefix}-parent-company`}>
            <Input
              id={`${prefix}-parent-company`}
              name="parentCompany"
              maxLength={120}
              disabled={pending}
              value={parentCompany}
              onChange={(event) => setParentCompany(event.target.value)}
            />
          </Field>
          <Field label="Requested credit limit" id={`${prefix}-requested-limit`}>
            <Input
              id={`${prefix}-requested-limit`}
              name="requestedCreditLimit"
              placeholder="$10,000"
              maxLength={40}
              disabled={pending}
              value={requestedCreditLimit}
              onChange={(event) => setRequestedCreditLimit(event.target.value)}
            />
          </Field>
        </div>

        <div className="grid gap-5 border-t border-border pt-5 sm:grid-cols-6">
          <div className="sm:col-span-4">
            <Field label="Street address" id={`${prefix}-street`} required>
              <Input
                id={`${prefix}-street`}
                name="street"
                autoComplete="street-address"
                maxLength={200}
                required
                disabled={pending}
                value={street}
                onChange={(event) => setStreet(event.target.value)}
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Suite or unit" id={`${prefix}-suite`}>
              <Input
                id={`${prefix}-suite`}
                name="suite"
                autoComplete="address-line2"
                maxLength={120}
                disabled={pending}
                value={suite}
                onChange={(event) => setSuite(event.target.value)}
              />
            </Field>
          </div>
          <div className="sm:col-span-3">
            <Field label="City" id={`${prefix}-city`} required>
              <Input
                id={`${prefix}-city`}
                name="city"
                autoComplete="address-level2"
                maxLength={120}
                required
                disabled={pending}
                value={city}
                onChange={(event) => setCity(event.target.value)}
              />
            </Field>
          </div>
          <div className="sm:col-span-1">
            <Field label="State" id={`${prefix}-state`} required>
              <Input
                id={`${prefix}-state`}
                name="state"
                autoComplete="address-level1"
                maxLength={80}
                required
                disabled={pending}
                value={stateRegion}
                onChange={(event) => setStateRegion(event.target.value)}
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Postal code" id={`${prefix}-postal-code`} required>
              <Input
                id={`${prefix}-postal-code`}
                name="postalCode"
                autoComplete="postal-code"
                maxLength={20}
                required
                disabled={pending}
                value={postalCode}
                onChange={(event) => setPostalCode(event.target.value)}
              />
            </Field>
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-5 border-t border-border pt-7">
        <legend className="font-display text-lg font-semibold text-ink">
          2. Applicant &amp; responsible principal
        </legend>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Applicant name" id={`${prefix}-applicant-name`} required>
            <Input
              id={`${prefix}-applicant-name`}
              name="applicantName"
              autoComplete="name"
              maxLength={120}
              required
              disabled={pending}
              value={applicantName}
              onChange={(event) => setApplicantName(event.target.value)}
            />
          </Field>
          <Field label="Applicant title" id={`${prefix}-applicant-title`} required>
            <Input
              id={`${prefix}-applicant-title`}
              name="applicantTitle"
              placeholder="Practice administrator, controller, owner"
              maxLength={120}
              required
              disabled={pending}
              value={applicantTitle}
              onChange={(event) => setApplicantTitle(event.target.value)}
            />
          </Field>
          <Field label="Email" id={`${prefix}-email`} required>
            <Input
              id={`${prefix}-email`}
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
              disabled={pending}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
          <Field label="Phone" id={`${prefix}-phone`} required>
            <Input
              id={`${prefix}-phone`}
              name="phone"
              type="tel"
              autoComplete="tel"
              maxLength={40}
              required
              disabled={pending}
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </Field>
        </div>

        <div className="space-y-4 border-t border-border pt-5">
          <p className="font-display text-sm font-medium text-ink">
            Responsible principal (if different from applicant)
          </p>
          <div className="grid gap-5 sm:grid-cols-3">
            <Field label="Principal name" id={`${prefix}-principal-name`}>
              <Input
                id={`${prefix}-principal-name`}
                name="principalName"
                maxLength={120}
                disabled={pending}
                value={principalName}
                onChange={(event) => setPrincipalName(event.target.value)}
              />
            </Field>
            <Field label="Principal title" id={`${prefix}-principal-title`}>
              <Input
                id={`${prefix}-principal-title`}
                name="principalTitle"
                maxLength={120}
                disabled={pending}
                value={principalTitle}
                onChange={(event) => setPrincipalTitle(event.target.value)}
              />
            </Field>
            <Field label="Principal phone" id={`${prefix}-principal-phone`}>
              <Input
                id={`${prefix}-principal-phone`}
                name="principalPhone"
                type="tel"
                maxLength={40}
                disabled={pending}
                value={principalPhone}
                onChange={(event) => setPrincipalPhone(event.target.value)}
              />
            </Field>
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-5 border-t border-border pt-7">
        <legend className="font-display text-lg font-semibold text-ink">
          3. Bank reference
        </legend>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label="Institution name" id={`${prefix}-bank-name`} required>
            <Input
              id={`${prefix}-bank-name`}
              name="bankInstitutionName"
              maxLength={120}
              required
              disabled={pending}
              value={bankInstitutionName}
              onChange={(event) => setBankInstitutionName(event.target.value)}
            />
          </Field>
          <Field label="City and state" id={`${prefix}-bank-city-state`}>
            <Input
              id={`${prefix}-bank-city-state`}
              name="bankCityState"
              placeholder="Irvine, CA"
              maxLength={120}
              disabled={pending}
              value={bankCityState}
              onChange={(event) => setBankCityState(event.target.value)}
            />
          </Field>
          <Field label="Bank phone" id={`${prefix}-bank-phone`}>
            <Input
              id={`${prefix}-bank-phone`}
              name="bankPhone"
              type="tel"
              maxLength={40}
              disabled={pending}
              value={bankPhone}
              onChange={(event) => setBankPhone(event.target.value)}
            />
          </Field>
        </div>
      </fieldset>

      <fieldset className="space-y-4 border-t border-border pt-7">
        <legend className="font-display text-lg font-semibold text-ink">
          4. Trade references (1 to 3)
        </legend>
        <p className="text-sm text-ink-secondary">
          Provide at least one active supplier or vendor reference.
        </p>

        <div className="space-y-4">
          {tradeReferences.map((reference, index) => (
            <div
              key={index}
              className="space-y-4 rounded-md border border-border bg-surface p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-display text-sm font-semibold text-ink">
                  Trade reference {index + 1}
                </p>
                {tradeReferences.length > 1 ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={pending}
                    onClick={() =>
                      setTradeReferences((current) =>
                        current.filter((_, entryIndex) => entryIndex !== index),
                      )
                    }
                  >
                    Remove
                  </Button>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Company name"
                  id={`${prefix}-trade-${index}-company`}
                  required
                >
                  <Input
                    id={`${prefix}-trade-${index}-company`}
                    maxLength={120}
                    required
                    disabled={pending}
                    value={reference.companyName}
                    onChange={(event) =>
                      updateTradeReference(index, { companyName: event.target.value })
                    }
                  />
                </Field>
                <Field
                  label="Contact name"
                  id={`${prefix}-trade-${index}-contact`}
                >
                  <Input
                    id={`${prefix}-trade-${index}-contact`}
                    maxLength={120}
                    disabled={pending}
                    value={reference.contactName}
                    onChange={(event) =>
                      updateTradeReference(index, { contactName: event.target.value })
                    }
                  />
                </Field>
                <Field label="Phone" id={`${prefix}-trade-${index}-phone`} required>
                  <Input
                    id={`${prefix}-trade-${index}-phone`}
                    type="tel"
                    maxLength={40}
                    required
                    disabled={pending}
                    value={reference.phone}
                    onChange={(event) =>
                      updateTradeReference(index, { phone: event.target.value })
                    }
                  />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Account since"
                    id={`${prefix}-trade-${index}-since`}
                  >
                    <Input
                      id={`${prefix}-trade-${index}-since`}
                      placeholder="2021"
                      maxLength={40}
                      disabled={pending}
                      value={reference.accountSince}
                      onChange={(event) =>
                        updateTradeReference(index, { accountSince: event.target.value })
                      }
                    />
                  </Field>
                  <Field
                    label="Credit limit"
                    id={`${prefix}-trade-${index}-limit`}
                  >
                    <Input
                      id={`${prefix}-trade-${index}-limit`}
                      placeholder="$5,000"
                      maxLength={40}
                      disabled={pending}
                      value={reference.creditLimit}
                      onChange={(event) =>
                        updateTradeReference(index, { creditLimit: event.target.value })
                      }
                    />
                  </Field>
                </div>
              </div>
            </div>
          ))}
        </div>

        {tradeReferences.length < 3 ? (
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={() =>
              setTradeReferences((current) => [...current, emptyTradeReference()])
            }
          >
            Add trade reference
          </Button>
        ) : null}
      </fieldset>

      <fieldset className="space-y-5 border-t border-border pt-7">
        <legend className="font-display text-lg font-semibold text-ink">
          5. Notes &amp; certification
        </legend>

        <Field label="Additional notes" id={`${prefix}-notes`}>
          <Textarea
            id={`${prefix}-notes`}
            name="notes"
            maxLength={2000}
            placeholder="Billing contact preferences, additional clinic locations, or context for our credit team."
            disabled={pending}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field>

        <label
          htmlFor={`${prefix}-terms-accepted`}
          className="flex cursor-pointer items-start gap-3 rounded-md border border-border bg-surface p-4 text-sm text-ink-secondary has-[:focus-visible]:border-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/20"
        >
          <input
            id={`${prefix}-terms-accepted`}
            name="termsAccepted"
            type="checkbox"
            required
            disabled={pending}
            checked={termsAccepted}
            onChange={(event) => setTermsAccepted(event.target.checked)}
            className="mt-1 size-4 shrink-0 rounded border-border-strong accent-primary"
          />
          <span className="text-pretty leading-relaxed">
            I certify that the information provided in this application is accurate and complete,
            authorize Total Health Supply to contact the listed bank and trade references, and agree
            to the{" "}
            <AppAnchor
              href="/credit-program-terms-and-conditions"
              target="_blank"
              rel="noopener noreferrer"
              className="font-display font-medium text-primary underline underline-offset-2 hover:text-primary-hover"
            >
              Credit Program Terms and Conditions
            </AppAnchor>
            .
          </span>
        </label>
      </fieldset>

      <IntakeHoneypot id={`${prefix}-website`} value={website} onChange={setWebsite} />

      {result && !result.ok ? (
        <IntakeStatus ref={alertRef} tone="error" message={result.message} />
      ) : null}

      <Button type="submit" disabled={pending}>
        {pending ? "Recording…" : "Submit credit application"}
      </Button>
    </form>
  );
}

function Field({
  label,
  id,
  required,
  children,
}: {
  label: string;
  id: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block font-display text-sm font-medium text-ink">
        {label}
        {required ? <span aria-hidden="true" className="text-danger"> *</span> : null}
      </label>
      {children}
    </div>
  );
}
