"use client";
import { useActionState, useState } from "react";
import {
  saveAccountAddresses,
  type AccountActionState,
} from "@/app/actions/account";
import {
  ACCOUNT_ADDRESS_FIELDS,
  accountAddressValues,
  accountCountryOptions,
  shippingMatchesBilling,
  type AccountAddressValues,
} from "@/lib/commerce/account-address";
import type { PortalCustomer } from "@/lib/commerce/types";

const control = "mt-2 block w-full rounded-md border border-border bg-bg p-3";

function AddressFields({
  kind,
  values,
}: {
  kind: "billing" | "shipping";
  values: AccountAddressValues;
}) {
  return ACCOUNT_ADDRESS_FIELDS.map((field) => {
    const id = `${kind}.${field.name}`;
    const autoComplete = `section-${kind} ${kind} ${field.auto}`;
    return (
      <label key={field.name} className="text-sm" htmlFor={id}>
        {field.label}
        {!field.required && <span className="text-muted"> (optional)</span>}
        {field.name === "country" ? (
          <select
            id={id}
            name={id}
            required
            defaultValue={values.country}
            autoComplete={autoComplete}
            className={control}
          >
            {accountCountryOptions(values.country).map((country) => (
              <option key={country.code} value={country.code}>
                {country.name}
              </option>
            ))}
          </select>
        ) : (
          <input
            id={id}
            name={id}
            required={field.required}
            defaultValue={values[field.name]}
            autoComplete={autoComplete}
            type={
              field.name === "email"
                ? "email"
                : field.name === "phone"
                  ? "tel"
                  : "text"
            }
            className={control}
          />
        )}
      </label>
    );
  });
}

export function AddressForm({ customer }: { customer: PortalCustomer }) {
  const initial: AccountActionState = { kind: "idle", message: "" };
  const [state, action, pending] = useActionState(
    saveAccountAddresses,
    initial,
  );
  const [sameAsBilling, setSameAsBilling] = useState(() =>
    shippingMatchesBilling(customer.billing, customer.shipping),
  );
  return (
    <form action={action}>
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <fieldset
          disabled={pending}
          className="min-w-0 rounded-xl border border-border p-5"
        >
          <legend className="px-2 font-display text-lg font-semibold">
            Billing address
          </legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <AddressFields
              kind="billing"
              values={accountAddressValues(customer.billing)}
            />
          </div>
        </fieldset>
        <fieldset
          disabled={pending}
          className="min-w-0 rounded-xl border border-border p-5"
        >
          <legend className="px-2 font-display text-lg font-semibold">
            Shipping address
          </legend>
          <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
            <input
              type="checkbox"
              name="shippingSameAsBilling"
              checked={sameAsBilling}
              onChange={(event) => setSameAsBilling(event.target.checked)}
              className="size-4 accent-primary"
            />
            Same as billing address
          </label>
          {/* Kept mounted so typed values survive toggling; disabled fields are not submitted. */}
          <fieldset
            disabled={sameAsBilling}
            className={sameAsBilling ? "hidden" : "mt-4 grid min-w-0 gap-4 sm:grid-cols-2"}
          >
            <AddressFields
              kind="shipping"
              values={accountAddressValues(customer.shipping)}
            />
          </fieldset>
        </fieldset>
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
