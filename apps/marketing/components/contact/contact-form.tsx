"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { IntakeStatus } from "@/components/intake/intake-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { SiteForm } from "@/lib/content/get-contact-form";
import { postIntake, type IntakeIdentity, type PostedIntake } from "@/lib/post-intake";

export function ContactForm({ form }: { form: SiteForm }) {
  const [values, setValues] = useState<Record<string, string>>({});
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
    const intake: Record<string, unknown> = { kind: "contact" };
    for (const field of form.fields) {
      const value = values[field.name]?.trim() ?? "";
      if (value) intake[field.name] = value;
    }
    const posted = await postIntake(intake, identity, website);
    setIdentity(posted.identity);
    setResult(posted);
    if (posted.ok) setValues({});
    setPending(false);
  }

  if (result?.ok) {
    return (
      <IntakeStatus
        ref={alertRef}
        tone="recorded"
        message={result.message}
      />
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        {form.fields.map((field) => {
          const fieldId = `contact-${field.name}`;
          const width = field.width === 50 ? "sm:col-span-1" : "sm:col-span-2";
          return (
            <div key={field.name} className={width}>
              <label htmlFor={fieldId} className="mb-2 block font-display text-sm font-medium text-ink">
                {field.label}
              </label>
              {field.blockType === "textarea" ? (
                <Textarea
                  id={fieldId}
                  name={field.name}
                  required={field.required}
                  disabled={pending}
                  value={values[field.name] ?? ""}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, [field.name]: event.target.value }))
                  }
                />
              ) : (
                <Input
                  id={fieldId}
                  name={field.name}
                  type={field.blockType === "email" ? "email" : "text"}
                  required={field.required}
                  disabled={pending}
                  value={values[field.name] ?? ""}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, [field.name]: event.target.value }))
                  }
                />
              )}
            </div>
          );
        })}
      </div>
      <Honeypot value={website} onChange={setWebsite} />
      {result && !result.ok ? (
        <IntakeStatus ref={alertRef} tone="error" message={result.message} />
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Recording…" : form.submitButtonLabel}
      </Button>
    </form>
  );
}

function Honeypot({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="absolute left-[-9999px] h-px w-px overflow-hidden" aria-hidden="true">
      <label htmlFor="intake-website">Website</label>
      <input
        id="intake-website"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}
