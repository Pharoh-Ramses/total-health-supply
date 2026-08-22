"use client";

import {
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { SiteForm, SiteFormField } from "@/lib/content/get-contact-form";

type ContactFormProps = {
  form: SiteForm;
};

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label
        htmlFor={htmlFor}
        className="mb-2 block font-display text-sm font-medium text-ink"
      >
        {label}
      </label>
      {children}
    </div>
  );
}

function getFieldWidthClass(field: SiteFormField) {
  return field.width === 50 ? "sm:col-span-1" : "sm:col-span-2";
}

function renderField(
  field: SiteFormField,
  fieldId: string,
  disabled: boolean,
) {
  const required = field.required;

  switch (field.blockType) {
    case "textarea":
      return (
        <Field label={field.label} htmlFor={fieldId}>
          <Textarea
            id={fieldId}
            name={field.name}
            required={required}
            disabled={disabled}
          />
        </Field>
      );
    case "email":
      return (
        <Field label={field.label} htmlFor={fieldId}>
          <Input
            id={fieldId}
            name={field.name}
            type="email"
            required={required}
            disabled={disabled}
          />
        </Field>
      );
    default:
      return (
        <Field label={field.label} htmlFor={fieldId}>
          <Input
            id={fieldId}
            name={field.name}
            type="text"
            required={required}
            disabled={disabled}
          />
        </Field>
      );
  }
}

export function ContactForm({ form }: ContactFormProps) {
  const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [isPending, setIsPending] = useState(false);

  if (status === "success") {
    return (
      <div className="rounded-lg border border-border bg-bg px-6 py-10 text-center">
        <h2 className="font-display text-xl font-semibold text-ink">
          Message sent
        </h2>
        <p className="mt-3 text-pretty text-sm text-ink-secondary">
          {form.confirmationMessage}
        </p>
      </div>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setIsPending(true);

    const formElement = event.currentTarget;
    const formData = new FormData(formElement);
    const payload: Record<string, string> = {};
    for (const field of form.fields) {
      payload[field.name] = String(formData.get(field.name) ?? "").trim();
    }

    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error("Submission failed");
      }

      setStatus("success");
      formElement.reset();
    } catch {
      setStatus("error");
      setErrorMessage(
        "We couldn't send your message right now. Please try again or contact us directly by phone or email.",
      );
    } finally {
      setIsPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        {form.fields.map((field) => {
          const fieldId = `contact-${field.name}`;
          return (
            <div key={field.name} className={getFieldWidthClass(field)}>
              {renderField(field, fieldId, isPending)}
            </div>
          );
        })}
      </div>

      {status === "error" ? (
        <p className="rounded-md border border-danger/20 bg-danger-subtle px-4 py-3 font-display text-sm text-danger">
          {errorMessage}
        </p>
      ) : null}

      <Button type="submit" disabled={isPending}>
        {isPending ? "Sending…" : form.submitButtonLabel}
      </Button>
    </form>
  );
}
