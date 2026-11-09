"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import { IntakeStatus } from "@/components/intake/intake-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { postIntake, type IntakeIdentity, type PostedIntake } from "@/lib/post-intake";

type Line = { label: string; quantity: string; unit: string };

const emptyLine = (): Line => ({ label: "", quantity: "", unit: "" });

export function QuoteForm({
  practiceContext = "",
  productContext = "",
}: {
  practiceContext?: string;
  productContext?: string;
}) {
  const [organization, setOrganization] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [practice, setPractice] = useState(practiceContext);
  const [product, setProduct] = useState(productContext);
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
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

  function updateLine(index: number, patch: Partial<Line>) {
    setLines((current) =>
      current.map((line, lineIndex) => (lineIndex === index ? { ...line, ...patch } : line)),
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
      lines: lines.map((line) => ({
        label: line.label,
        quantity: line.quantity,
        unit: line.unit,
      })),
    };
    if (phone.trim()) intake.phone = phone;
    if (message.trim()) intake.message = message;
    if (practice.trim()) intake.practiceContext = practice;
    if (product.trim()) intake.productContext = product;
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
      setLines([emptyLine()]);
    }
    setPending(false);
  }

  if (result?.ok) {
    return <IntakeStatus ref={alertRef} tone="recorded" message={result.message} />;
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <p className="text-sm text-ink-secondary">
        This asks for pricing. It does not reserve stock, place an order, or agree a price.
        {practice || product
          ? " The context below came from the page you opened. It is a note, not a catalog price."
          : ""}
      </p>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Organization" id="quote-organization">
          <Input id="quote-organization" name="organization" required disabled={pending} value={organization} onChange={(event) => setOrganization(event.target.value)} />
        </Field>
        <Field label="Your name" id="quote-name">
          <Input id="quote-name" name="name" required disabled={pending} value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="Email" id="quote-email">
          <Input id="quote-email" name="email" type="email" required disabled={pending} value={email} onChange={(event) => setEmail(event.target.value)} />
        </Field>
        <Field label="Phone" id="quote-phone">
          <Input id="quote-phone" name="phone" disabled={pending} value={phone} onChange={(event) => setPhone(event.target.value)} />
        </Field>
        <Field label="Practice context" id="quote-practice">
          <Input id="quote-practice" name="practiceContext" disabled={pending} value={practice} onChange={(event) => setPractice(event.target.value)} />
        </Field>
        <Field label="Product context" id="quote-product">
          <Input id="quote-product" name="productContext" disabled={pending} value={product} onChange={(event) => setProduct(event.target.value)} />
        </Field>
      </div>
      <fieldset className="space-y-4">
        <legend className="font-display text-sm font-medium text-ink">Lines</legend>
        {lines.map((line, index) => (
          <div key={index} className="grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_8rem_8rem_auto]">
            <Input
              aria-label={`Line ${index + 1} product`}
              required
              disabled={pending}
              value={line.label}
              onChange={(event) => updateLine(index, { label: event.target.value })}
            />
            <Input
              aria-label={`Line ${index + 1} quantity`}
              required
              inputMode="decimal"
              disabled={pending}
              value={line.quantity}
              onChange={(event) => updateLine(index, { quantity: event.target.value })}
            />
            <Input
              aria-label={`Line ${index + 1} unit`}
              required
              disabled={pending}
              placeholder="box"
              value={line.unit}
              onChange={(event) => updateLine(index, { unit: event.target.value })}
            />
            {lines.length > 1 ? (
              <Button type="button" variant="secondary" disabled={pending} onClick={() => setLines(lines.filter((_, lineIndex) => lineIndex !== index))}>
                Remove
              </Button>
            ) : null}
          </div>
        ))}
        {lines.length < 12 ? (
          <Button type="button" variant="secondary" disabled={pending} onClick={() => setLines([...lines, emptyLine()])}>
            Add line
          </Button>
        ) : null}
      </fieldset>
      <Field label="Message" id="quote-message">
        <Textarea id="quote-message" name="message" disabled={pending} value={message} onChange={(event) => setMessage(event.target.value)} />
      </Field>
      <div className="absolute left-[-9999px] h-px w-px overflow-hidden" aria-hidden="true">
        <label htmlFor="quote-website">Website</label>
        <input id="quote-website" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} />
      </div>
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
  children,
}: {
  label: string;
  id: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block font-display text-sm font-medium text-ink">
        {label}
      </label>
      {children}
    </div>
  );
}
