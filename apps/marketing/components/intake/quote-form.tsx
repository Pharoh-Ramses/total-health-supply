"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  PREFERRED_CONTACT_LABELS,
  PREFERRED_CONTACT_METHODS,
  type IntakeDepartment,
  type PreferredContactMethod,
  type QuoteLine,
} from "@ths/backend/intake";

import { DepartmentField } from "@/components/intake/department-field";
import { IntakeHoneypot } from "@/components/intake/honeypot";
import { IntakeStatus } from "@/components/intake/intake-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { postIntake, type IntakeIdentity, type PostedIntake } from "@/lib/post-intake";

const emptyLine = (): QuoteLine => ({ label: "", quantity: "", unit: "" });

export function QuoteForm({
  practiceContext = "",
  productContext = "",
  line,
  sourcePath,
  campaign,
}: {
  practiceContext?: string;
  productContext?: string;
  line?: QuoteLine;
  sourcePath?: string;
  campaign?: string;
}) {
  const prefix = useId();
  const [organization, setOrganization] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [practice, setPractice] = useState(practiceContext);
  const [product, setProduct] = useState(productContext);
  const [departments, setDepartments] = useState<IntakeDepartment[]>([]);
  const [preferredContact, setPreferredContact] = useState<"" | PreferredContactMethod>("");
  const [representative, setRepresentative] = useState("");
  const [referralSource, setReferralSource] = useState("");
  const [lines, setLines] = useState<QuoteLine[]>([line ?? emptyLine()]);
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

  function updateLine(index: number, patch: Partial<QuoteLine>) {
    setLines((current) =>
      current.map((line, lineIndex) => (lineIndex === index ? { ...line, ...patch } : line)),
    );
  }

  function toggleDepartment(department: IntakeDepartment) {
    setDepartments((current) =>
      current.includes(department)
        ? current.filter((item) => item !== department)
        : [...current, department],
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    const intake: Record<string, unknown> = {
      kind: "quote",
      organization,
      name,
      email,
      lines,
    };
    if (phone.trim()) intake.phone = phone;
    if (message.trim()) intake.message = message;
    if (practice.trim()) intake.practiceContext = practice;
    if (product.trim()) intake.productContext = product;
    if (departments.length > 0) intake.departments = departments;
    if (preferredContact) intake.preferredContact = preferredContact;
    if (representative.trim()) intake.representative = representative;
    if (referralSource.trim()) intake.referralSource = referralSource;
    if (sourcePath?.trim()) intake.sourcePath = sourcePath.trim();
    if (campaign?.trim()) intake.campaign = campaign.trim();

    const posted = await postIntake(intake, identity, website);
    setIdentity(posted.identity);
    setResult(posted);
    if (posted.ok) {
      setOrganization("");
      setName("");
      setEmail("");
      setPhone("");
      setMessage("");
      setPractice("");
      setProduct("");
      setDepartments([]);
      setPreferredContact("");
      setRepresentative("");
      setReferralSource("");
      setLines([emptyLine()]);
    }
    setPending(false);
  }

  if (result?.ok) {
    return <IntakeStatus ref={alertRef} tone="recorded" message={result.message} />;
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <p className="text-sm text-ink-secondary">
        {line
          ? "Check the product, quantity and unit we filled in. You can edit them before sending."
          : "Tell us which products you need and how many units of each."}
      </p>
      <fieldset className="space-y-4 border-t border-border pt-6">
        <legend className="font-display text-base font-semibold text-ink">Products</legend>
        {lines.map((line, index) => (
          <div key={index} className="grid grid-cols-[minmax(5rem,1fr)_2fr] items-end gap-3 sm:grid-cols-[1fr_2fr_auto]">
            <label className="col-span-full text-sm font-medium text-ink">
              Product or SKU
              <Input
                className="mt-2"
                aria-label={`Line ${index + 1} product`}
                required
                maxLength={200}
                disabled={pending}
                value={line.label}
                onChange={(event) => updateLine(index, { label: event.target.value })}
              />
            </label>
            <label className="text-sm font-medium text-ink">
              Quantity
              <Input
                className="mt-2"
                aria-label={`Line ${index + 1} quantity`}
                required
                inputMode="decimal"
                disabled={pending}
                value={line.quantity}
                onChange={(event) => updateLine(index, { quantity: event.target.value })}
              />
            </label>
            <label className="text-sm font-medium text-ink">
              Unit or pack size
              <Input
                className="mt-2"
                aria-label={`Line ${index + 1} unit`}
                required
                maxLength={120}
                disabled={pending}
                placeholder="Box of 50"
                value={line.unit}
                onChange={(event) => updateLine(index, { unit: event.target.value })}
              />
            </label>
            {lines.length > 1 ? (
              <Button
                type="button"
                variant="secondary"
                disabled={pending}
                onClick={() => setLines(lines.filter((_, lineIndex) => lineIndex !== index))}
              >
                Remove line {index + 1}
              </Button>
            ) : null}
          </div>
        ))}
        {lines.length < 12 ? (
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={() => setLines([...lines, emptyLine()])}
          >
            Add line
          </Button>
        ) : null}
      </fieldset>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Organization" id={`${prefix}-organization`} required>
          <Input
            id={`${prefix}-organization`}
            name="organization"
            autoComplete="organization"
            required
            disabled={pending}
            value={organization}
            onChange={(event) => setOrganization(event.target.value)}
          />
        </Field>
        <Field label="Your name" id={`${prefix}-name`} required>
          <Input
            id={`${prefix}-name`}
            name="name"
            autoComplete="name"
            required
            disabled={pending}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="Email" id={`${prefix}-email`} required>
          <Input
            id={`${prefix}-email`}
            name="email"
            type="email"
            autoComplete="email"
            required
            disabled={pending}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <Field label="Phone" id={`${prefix}-phone`}>
          <Input
            id={`${prefix}-phone`}
            name="phone"
            type="tel"
            autoComplete="tel"
            disabled={pending}
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        </Field>
        <Field label="Type of practice" id={`${prefix}-practice`}>
          <Input
            id={`${prefix}-practice`}
            name="practiceContext"
            disabled={pending}
            value={practice}
            onChange={(event) => setPractice(event.target.value)}
          />
        </Field>
        <Field label="Product notes" id={`${prefix}-product`}>
          <Input
            id={`${prefix}-product`}
            name="productContext"
            disabled={pending}
            value={product}
            onChange={(event) => setProduct(event.target.value)}
          />
        </Field>
      </div>

      <fieldset className="space-y-5 border-t border-border pt-6">
        <legend className="font-display text-base font-semibold text-ink">
          Contact preferences
        </legend>
        <DepartmentField
          idPrefix={prefix}
          legend="Who needs supplies?"
          selected={departments}
          disabled={pending}
          onToggle={toggleDepartment}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Preferred contact method" id={`${prefix}-preferred-contact`}>
            <Select
              id={`${prefix}-preferred-contact`}
              name="preferredContact"
              disabled={pending}
              value={preferredContact}
              onChange={(event) =>
                setPreferredContact(event.target.value as "" | PreferredContactMethod)
              }
            >
              <option value="">No preference</option>
              {PREFERRED_CONTACT_METHODS.map((method) => (
                <option key={method} value={method}>
                  {PREFERRED_CONTACT_LABELS[method]}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Sales representative (if you have spoken with one)"
            id={`${prefix}-representative`}
          >
            <Input
              id={`${prefix}-representative`}
              name="representative"
              maxLength={120}
              disabled={pending}
              value={representative}
              onChange={(event) => setRepresentative(event.target.value)}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="How did you hear about us?" id={`${prefix}-referral-source`}>
              <Input
                id={`${prefix}-referral-source`}
                name="referralSource"
                maxLength={120}
                placeholder="Google, colleague, conference, or sales rep"
                disabled={pending}
                value={referralSource}
                onChange={(event) => setReferralSource(event.target.value)}
              />
            </Field>
          </div>
        </div>
      </fieldset>

      <Field label="Message" id={`${prefix}-message`}>
        <Textarea
          id={`${prefix}-message`}
          name="message"
          disabled={pending}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
      </Field>
      <IntakeHoneypot id={`${prefix}-website`} value={website} onChange={setWebsite} />
      {result && !result.ok ? <IntakeStatus ref={alertRef} tone="error" message={result.message} /> : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Recording…" : "Request pricing"}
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
