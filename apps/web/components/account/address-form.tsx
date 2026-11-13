"use client";
import { useActionState } from "react";
import {
  saveAccountAddresses,
  type AccountActionState,
} from "@/app/actions/account";
import type { PortalCustomer } from "@/lib/commerce/types";
const fields = [
  {
    name: "firstName",
    label: "First name",
    auto: "given-name",
    required: true,
  },
  { name: "lastName", label: "Last name", auto: "family-name", required: true },
  { name: "company", label: "Company", auto: "organization", required: false },
  {
    name: "address1",
    label: "Street address",
    auto: "address-line1",
    required: true,
  },
  {
    name: "address2",
    label: "Apartment, suite, etc.",
    auto: "address-line2",
    required: false,
  },
  { name: "city", label: "City", auto: "address-level2", required: true },
  {
    name: "state",
    label: "State / region",
    auto: "address-level1",
    required: true,
  },
  {
    name: "postcode",
    label: "Postal code",
    auto: "postal-code",
    required: true,
  },
  { name: "country", label: "Country code", auto: "country", required: true },
  { name: "phone", label: "Phone", auto: "tel", required: false },
  { name: "email", label: "Email", auto: "email", required: false },
] satisfies Array<{
  name: keyof NonNullable<PortalCustomer["billing"]>;
  label: string;
  auto: string;
  required: boolean;
}>;
export function AddressForm({ customer }: { customer: PortalCustomer }) {
  const initial: AccountActionState = { kind: "idle", message: "" };
  const [state, action, pending] = useActionState(
    saveAccountAddresses,
    initial,
  );
  return (
    <form action={action}>
      <div className="grid items-start gap-6 xl:grid-cols-2">
        {(["billing", "shipping"] as const).map((kind) => (
          <fieldset
            key={kind}
            disabled={pending}
            className="rounded-xl border border-border p-5"
          >
            <legend className="px-2 font-display text-lg font-semibold capitalize">
              {kind} address
            </legend>
            <div className="grid gap-4 sm:grid-cols-2">
              {fields.map((field) => (
                <label
                  key={field.name}
                  className="text-sm"
                  htmlFor={`${kind}.${field.name}`}
                >
                  {field.label}
                  {!field.required && (
                    <span className="text-muted"> (optional)</span>
                  )}
                  <input
                    id={`${kind}.${field.name}`}
                    name={`${kind}.${field.name}`}
                    required={field.required}
                    defaultValue={
                      customer[kind]?.[field.name] ??
                      (field.name === "country" ? "US" : "")
                    }
                    autoComplete={`section-${kind} ${kind} ${field.auto}`}
                    type={
                      field.name === "email"
                        ? "email"
                        : field.name === "phone"
                          ? "tel"
                          : "text"
                    }
                    className="mt-2 block w-full rounded-md border border-border bg-bg p-3"
                  />
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <button
        disabled={pending}
        className="mt-6 rounded-md bg-primary px-5 py-3 font-semibold text-white disabled:opacity-50"
      >
        {pending ? "Saving…" : "Save addresses"}
      </button>
      <p
        className="mt-3 text-sm"
        role={state.kind === "error" ? "alert" : "status"}
      >
        {state.message}
      </p>
    </form>
  );
}
