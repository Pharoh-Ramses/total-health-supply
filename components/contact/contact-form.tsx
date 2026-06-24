"use client";

import { useRouter } from "next/navigation";
import {
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { lexicalToPlainText } from "@/lib/payload/lexical-text";
import type { SiteForm, SiteFormField } from "@/lib/payload/get-contact-form";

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
  if ("width" in field && field.width === 50) {
    return "sm:col-span-1";
  }

  return "sm:col-span-2";
}

function isInputField(
  field: SiteFormField,
): field is SiteFormField & { name: string; label?: string | null } {
  return field.blockType !== "message" && "name" in field;
}

function renderField(
  field: SiteFormField,
  fieldId: string,
  disabled: boolean,
) {
  if (!isInputField(field)) {
    return null;
  }

  const label = field.label ?? field.name;
  const required = "required" in field ? Boolean(field.required) : false;

  switch (field.blockType) {
    case "textarea":
      return (
        <Field label={label} htmlFor={fieldId}>
          <Textarea
            id={fieldId}
            name={field.name}
            defaultValue={
              "defaultValue" in field ? field.defaultValue ?? undefined : undefined
            }
            required={required}
            disabled={disabled}
          />
        </Field>
      );
    case "select":
      return (
        <Field label={label} htmlFor={fieldId}>
          <select
            id={fieldId}
            name={field.name}
            defaultValue={field.defaultValue ?? ""}
            required={required}
            disabled={disabled}
            className="h-11 w-full rounded-md border border-border bg-bg px-4 font-display text-sm text-ink transition-[border-color,box-shadow] duration-[var(--duration-fast)] hover:border-border-strong focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
          >
            {field.placeholder ? (
              <option value="">{field.placeholder}</option>
            ) : null}
            {field.options?.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
      );
    case "checkbox":
      return (
        <label className="flex items-start gap-3 font-display text-sm text-ink-secondary">
          <input
            id={fieldId}
            name={field.name}
            type="checkbox"
            defaultChecked={Boolean(field.defaultValue)}
            required={required}
            disabled={disabled}
            className="mt-1 size-4 rounded border-border text-primary focus:ring-primary/20"
          />
          <span>{label}</span>
        </label>
      );
    case "radio":
      return (
        <fieldset>
          <legend className="mb-2 block font-display text-sm font-medium text-ink">
            {label}
          </legend>
          <div className="space-y-2">
            {field.options?.map((option) => (
              <label
                key={option.value}
                className="flex items-center gap-3 font-display text-sm text-ink-secondary"
              >
                <input
                  type="radio"
                  name={field.name}
                  value={option.value}
                  defaultChecked={field.defaultValue === option.value}
                  required={required}
                  disabled={disabled}
                  className="size-4 border-border text-primary focus:ring-primary/20"
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      );
    case "email":
      return (
        <Field label={label} htmlFor={fieldId}>
          <Input
            id={fieldId}
            name={field.name}
            type="email"
            autoComplete="email"
            defaultValue={field.defaultValue ?? undefined}
            required={required}
            disabled={disabled}
          />
        </Field>
      );
    case "number":
      return (
        <Field label={label} htmlFor={fieldId}>
          <Input
            id={fieldId}
            name={field.name}
            type="number"
            defaultValue={field.defaultValue ?? undefined}
            required={required}
            disabled={disabled}
          />
        </Field>
      );
    default:
      return (
        <Field label={label} htmlFor={fieldId}>
          <Input
            id={fieldId}
            name={field.name}
            type="text"
            defaultValue={
              "defaultValue" in field ? field.defaultValue ?? undefined : undefined
            }
            required={required}
            disabled={disabled}
          />
        </Field>
      );
  }
}

export function ContactForm({ form }: ContactFormProps) {
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [isPending, setIsPending] = useState(false);

  if (status === "success") {
    const confirmationText =
      lexicalToPlainText(form.confirmationMessage) ||
      "Thanks for reaching out. Our customer care team will get back to you soon.";

    return (
      <div className="rounded-lg border border-border bg-bg px-6 py-10 text-center">
        <h2 className="font-display text-xl font-semibold text-ink">
          Message sent
        </h2>
        <p className="mt-3 text-pretty text-sm text-ink-secondary">
          {confirmationText}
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
    const submissionData = form.fields
      .filter(isInputField)
      .flatMap((field) => {
        if (field.blockType === "checkbox") {
          return [
            {
              field: field.name,
              value: formData.get(field.name) === "on" ? "true" : "false",
            },
          ];
        }

        const value = formData.get(field.name);
        if (value == null || String(value).trim() === "") {
          return [];
        }

        return [{ field: field.name, value: String(value) }];
      });

    try {
      const response = await fetch("/api/payload/form-submissions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          form: form.id === "default-contact-form" ? undefined : form.id,
          submissionData,
        }),
      });

      if (!response.ok) {
        throw new Error("Submission failed");
      }

      if (form.confirmationType === "redirect" && form.redirectUrl) {
        router.push(form.redirectUrl);
        return;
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

  const inputFields = form.fields.filter(isInputField);

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        {form.fields.map((field, index) => {
          if (field.blockType === "message") {
            const messageText = lexicalToPlainText(field.message);
            if (!messageText) {
              return null;
            }

            return (
              <p
                key={`message-${index}`}
                className="sm:col-span-2 text-pretty text-sm text-ink-secondary"
              >
                {messageText}
              </p>
            );
          }

          const fieldId = `contact-${field.name}`;

          return (
            <div key={field.id ?? field.name} className={getFieldWidthClass(field)}>
              {renderField(field, fieldId, isPending)}
            </div>
          );
        })}
      </div>

      {form.id === "default-contact-form" ? (
        <p className="rounded-md border border-border bg-surface px-4 py-3 font-display text-sm text-ink-secondary">
          This form is using built-in defaults. Create or publish the Contact
          Us form in Payload admin to manage fields and notifications.
        </p>
      ) : null}

      {status === "error" ? (
        <p className="rounded-md border border-danger/20 bg-danger-subtle px-4 py-3 font-display text-sm text-danger">
          {errorMessage}
        </p>
      ) : null}

      <Button
        type="submit"
        disabled={
          isPending || inputFields.length === 0 || form.id === "default-contact-form"
        }
      >
        {isPending ? "Sending…" : form.submitButtonLabel ?? "Send message"}
      </Button>
    </form>
  );
}
