"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  INDIVIDUAL_PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  type IndividualPaymentMethod,
} from "@ths/backend/intake";

import { IntakeHoneypot } from "@/components/intake/honeypot";
import { IntakeStatus } from "@/components/intake/intake-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { postIntake, type IntakeIdentity, type PostedIntake } from "@/lib/post-intake";

export function IndividualInterestForm({
  sourcePath,
  campaign,
}: {
  sourcePath?: string;
  campaign?: string;
}) {
  const prefix = useId();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"" | IndividualPaymentMethod>("");
  const [message, setMessage] = useState("");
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    const intake: Record<string, unknown> = {
      kind: "individual",
      firstName,
      lastName,
      email,
      phone,
      paymentMethod,
    };
    if (message.trim()) intake.message = message;
    if (sourcePath?.trim()) intake.sourcePath = sourcePath.trim();
    if (campaign?.trim()) intake.campaign = campaign.trim();

    const posted = await postIntake(intake, identity, website);
    setIdentity(posted.identity);
    setResult(posted);
    if (posted.ok) {
      setFirstName("");
      setLastName("");
      setEmail("");
      setPhone("");
      setPaymentMethod("");
      setMessage("");
    }
    setPending(false);
  }

  if (result?.ok) {
    return <IntakeStatus ref={alertRef} tone="recorded" message={result.message} />;
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="First name" id={`${prefix}-first-name`} required>
          <Input
            id={`${prefix}-first-name`}
            name="firstName"
            autoComplete="given-name"
            maxLength={120}
            required
            disabled={pending}
            value={firstName}
            onChange={(event) => setFirstName(event.target.value)}
          />
        </Field>
        <Field label="Last name" id={`${prefix}-last-name`} required>
          <Input
            id={`${prefix}-last-name`}
            name="lastName"
            autoComplete="family-name"
            maxLength={120}
            required
            disabled={pending}
            value={lastName}
            onChange={(event) => setLastName(event.target.value)}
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

      <fieldset className="space-y-2.5">
        <legend className="font-display text-sm font-medium text-ink">
          Payment method
          <span aria-hidden="true" className="text-danger"> *</span>
        </legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {INDIVIDUAL_PAYMENT_METHODS.map((method) => {
            const selected = paymentMethod === method;
            const inputId = `${prefix}-payment-${method}`;
            return (
              <label
                key={method}
                htmlFor={inputId}
                className={[
                  "flex cursor-pointer items-center gap-3 rounded-md border px-4 py-3 font-display text-sm font-medium transition-colors",
                  "has-[:focus-visible]:border-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/20",
                  selected
                    ? "border-primary bg-primary-subtle text-ink"
                    : "border-border bg-bg text-ink-secondary hover:border-border-strong",
                  pending ? "cursor-not-allowed opacity-50" : "",
                ].join(" ")}
              >
                <input
                  id={inputId}
                  type="radio"
                  name={`${prefix}-payment-method`}
                  value={method}
                  checked={selected}
                  required
                  disabled={pending}
                  onChange={() => setPaymentMethod(method)}
                  className="size-4 accent-primary"
                />
                <span>{PAYMENT_METHOD_LABELS[method]}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <Field label="Comments or supply details" id={`${prefix}-message`}>
        <Textarea
          id={`${prefix}-message`}
          name="message"
          maxLength={2000}
          placeholder="Tell us which supplies you need, insurance questions, or quantity details."
          disabled={pending}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
      </Field>

      <p className="text-pretty text-xs leading-relaxed text-ink-secondary">
        Submitting this form records an inquiry for our team to review benefits or self-pay options.
        It does not verify coverage or place an order.
      </p>

      <IntakeHoneypot id={`${prefix}-website`} value={website} onChange={setWebsite} />

      {result && !result.ok ? (
        <IntakeStatus ref={alertRef} tone="error" message={result.message} />
      ) : null}

      <Button type="submit" disabled={pending}>
        {pending ? "Recording…" : "Submit inquiry"}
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
