"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { IntakeDepartment } from "@ths/backend/intake";

import { DepartmentField } from "@/components/intake/department-field";
import { IntakeHoneypot } from "@/components/intake/honeypot";
import { IntakeStatus } from "@/components/intake/intake-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  defaultContactForm,
  type SiteForm,
  type SiteFormField,
} from "@/lib/content/get-contact-form";
import { postIntake, type IntakeIdentity, type PostedIntake } from "@/lib/post-intake";

export function ContactForm({
  form = defaultContactForm,
  sourcePath,
  campaign,
}: {
  form?: SiteForm;
  sourcePath?: string;
  campaign?: string;
}) {
  const prefix = useId();
  const [values, setValues] = useState<Record<string, string>>({});
  const [departments, setDepartments] = useState<IntakeDepartment[]>([]);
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
    const intake: Record<string, unknown> = { kind: "contact" };
    for (const field of form.fields) {
      const value = values[field.name]?.trim() ?? "";
      if (value) intake[field.name] = value;
    }
    if (departments.length > 0) {
      intake.departments = departments;
    }
    if (sourcePath?.trim()) intake.sourcePath = sourcePath.trim();
    if (campaign?.trim()) intake.campaign = campaign.trim();
    const posted = await postIntake(intake, identity, website);
    setIdentity(posted.identity);
    setResult(posted);
    if (posted.ok) {
      setValues({});
      setDepartments([]);
    }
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

  const primaryFields = form.fields.filter((field) => field.blockType !== "textarea");
  const textareaFields = form.fields.filter((field) => field.blockType === "textarea");

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        {primaryFields.map((field) => (
          <ContactField
            key={field.name}
            idPrefix={prefix}
            field={field}
            value={values[field.name] ?? ""}
            disabled={pending}
            onChange={(nextValue) =>
              setValues((current) => ({ ...current, [field.name]: nextValue }))
            }
          />
        ))}
      </div>
      <DepartmentField
        idPrefix={prefix}
        legend="Department you want to reach"
        selected={departments}
        disabled={pending}
        onToggle={toggleDepartment}
      />
      {textareaFields.map((field) => (
        <ContactField
          key={field.name}
          idPrefix={prefix}
          field={field}
          value={values[field.name] ?? ""}
          disabled={pending}
          onChange={(nextValue) =>
            setValues((current) => ({ ...current, [field.name]: nextValue }))
          }
        />
      ))}
      <IntakeHoneypot id={`${prefix}-website`} value={website} onChange={setWebsite} />
      {result && !result.ok ? (
        <IntakeStatus ref={alertRef} tone="error" message={result.message} />
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Recording…" : form.submitButtonLabel}
      </Button>
    </form>
  );
}

function ContactField({
  idPrefix,
  field,
  value,
  disabled,
  onChange,
}: {
  idPrefix: string;
  field: SiteFormField;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const fieldId = `${idPrefix}-${field.name}`;
  const width = field.width === 50 ? "sm:col-span-1" : "sm:col-span-2";

  return (
    <div className={width}>
      <label htmlFor={fieldId} className="mb-2 block font-display text-sm font-medium text-ink">
        {field.label}
        {field.required ? <span aria-hidden="true" className="text-danger"> *</span> : null}
      </label>
      {field.blockType === "textarea" ? (
        <Textarea
          id={fieldId}
          name={field.name}
          required={field.required}
          disabled={disabled}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <Input
          id={fieldId}
          name={field.name}
          type={field.blockType}
          autoComplete={field.autoComplete}
          required={field.required}
          disabled={disabled}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  );
}
