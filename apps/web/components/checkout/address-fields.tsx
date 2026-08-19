"use client";

import type { ReactNode } from "react";

import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  US_STATES,
  countriesForAddress,
  type CheckoutAddress,
  type CheckoutAddressErrors,
} from "@/lib/checkout/address";
import { cn } from "@/lib/utils";

type AddressFieldsProps = {
  idPrefix: string;
  autoCompletePrefix: "shipping" | "billing";
  address: CheckoutAddress;
  errors?: CheckoutAddressErrors;
  disabled?: boolean;
  onChange: <K extends keyof CheckoutAddress>(
    key: K,
    value: CheckoutAddress[K],
  ) => void;
};

function Field({
  id,
  label,
  error,
  optional,
  className,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  optional?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const errorId = error ? `${id}-error` : undefined;

  return (
    <div className={className}>
      <label
        htmlFor={id}
        className="mb-1.5 flex items-baseline justify-between gap-3 font-display text-sm font-medium text-ink"
      >
        <span>{label}</span>
        {optional ? (
          <span className="font-normal text-muted">Optional</span>
        ) : null}
      </label>
      {children}
      {error ? (
        <p id={errorId} className="mt-1.5 font-display text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function invalidClass(error?: string) {
  return error
    ? "border-danger focus:border-danger focus:ring-danger/20"
    : undefined;
}

export function AddressFields({
  idPrefix,
  autoCompletePrefix,
  address,
  errors = {},
  disabled = false,
  onChange,
}: AddressFieldsProps) {
  const countries = countriesForAddress(address);
  const isUs = address.country === "US";

  return (
    <div className="grid gap-4 sm:grid-cols-6">
      <Field
        id={`${idPrefix}-first-name`}
        label="First name"
        error={errors.firstName}
        className="sm:col-span-3"
      >
        <Input
          id={`${idPrefix}-first-name`}
          value={address.firstName}
          onChange={(event) => onChange("firstName", event.target.value)}
          autoComplete={`${autoCompletePrefix} given-name`}
          required
          disabled={disabled}
          aria-invalid={Boolean(errors.firstName)}
          aria-describedby={errors.firstName ? `${idPrefix}-first-name-error` : undefined}
          className={cn(invalidClass(errors.firstName))}
        />
      </Field>
      <Field
        id={`${idPrefix}-last-name`}
        label="Last name"
        error={errors.lastName}
        className="sm:col-span-3"
      >
        <Input
          id={`${idPrefix}-last-name`}
          value={address.lastName}
          onChange={(event) => onChange("lastName", event.target.value)}
          autoComplete={`${autoCompletePrefix} family-name`}
          required
          disabled={disabled}
          aria-invalid={Boolean(errors.lastName)}
          aria-describedby={errors.lastName ? `${idPrefix}-last-name-error` : undefined}
          className={cn(invalidClass(errors.lastName))}
        />
      </Field>
      <Field
        id={`${idPrefix}-company`}
        label="Company"
        optional
        className="sm:col-span-6"
      >
        <Input
          id={`${idPrefix}-company`}
          value={address.company}
          onChange={(event) => onChange("company", event.target.value)}
          autoComplete={`${autoCompletePrefix} organization`}
          disabled={disabled}
        />
      </Field>
      <Field
        id={`${idPrefix}-address1`}
        label="Address"
        error={errors.address1}
        className="sm:col-span-6"
      >
        <Input
          id={`${idPrefix}-address1`}
          value={address.address1}
          onChange={(event) => onChange("address1", event.target.value)}
          autoComplete={`${autoCompletePrefix} address-line1`}
          required
          disabled={disabled}
          aria-invalid={Boolean(errors.address1)}
          aria-describedby={errors.address1 ? `${idPrefix}-address1-error` : undefined}
          className={cn(invalidClass(errors.address1))}
        />
      </Field>
      <Field
        id={`${idPrefix}-address2`}
        label="Apartment, suite, or floor"
        optional
        className="sm:col-span-6"
      >
        <Input
          id={`${idPrefix}-address2`}
          value={address.address2}
          onChange={(event) => onChange("address2", event.target.value)}
          autoComplete={`${autoCompletePrefix} address-line2`}
          disabled={disabled}
        />
      </Field>
      <Field
        id={`${idPrefix}-city`}
        label="City"
        error={errors.city}
        className="sm:col-span-6 md:col-span-2"
      >
        <Input
          id={`${idPrefix}-city`}
          value={address.city}
          onChange={(event) => onChange("city", event.target.value)}
          autoComplete={`${autoCompletePrefix} address-level2`}
          required
          disabled={disabled}
          aria-invalid={Boolean(errors.city)}
          aria-describedby={errors.city ? `${idPrefix}-city-error` : undefined}
          className={cn(invalidClass(errors.city))}
        />
      </Field>
      <Field
        id={`${idPrefix}-state`}
        label={isUs ? "State" : "State / region"}
        error={errors.state}
        className="sm:col-span-3 md:col-span-2"
      >
        {isUs ? (
          <Select
            id={`${idPrefix}-state`}
            value={address.state}
            onChange={(event) => onChange("state", event.target.value)}
            autoComplete={`${autoCompletePrefix} address-level1`}
            required
            disabled={disabled}
            aria-invalid={Boolean(errors.state)}
            aria-describedby={errors.state ? `${idPrefix}-state-error` : undefined}
            className={cn(invalidClass(errors.state))}
          >
            <option value="">Select</option>
            {US_STATES.map((state) => (
              <option key={state.code} value={state.code}>
                {state.name}
              </option>
            ))}
          </Select>
        ) : (
          <Input
            id={`${idPrefix}-state`}
            value={address.state}
            onChange={(event) => onChange("state", event.target.value)}
            autoComplete={`${autoCompletePrefix} address-level1`}
            required
            disabled={disabled}
            aria-invalid={Boolean(errors.state)}
            aria-describedby={errors.state ? `${idPrefix}-state-error` : undefined}
            className={cn(invalidClass(errors.state))}
          />
        )}
      </Field>
      <Field
        id={`${idPrefix}-postcode`}
        label={isUs ? "ZIP code" : "Postal code"}
        error={errors.postcode}
        className="sm:col-span-3 md:col-span-2"
      >
        <Input
          id={`${idPrefix}-postcode`}
          value={address.postcode}
          onChange={(event) => onChange("postcode", event.target.value)}
          autoComplete={`${autoCompletePrefix} postal-code`}
          inputMode="numeric"
          required
          disabled={disabled}
          aria-invalid={Boolean(errors.postcode)}
          aria-describedby={errors.postcode ? `${idPrefix}-postcode-error` : undefined}
          className={cn(invalidClass(errors.postcode))}
        />
      </Field>
      <Field
        id={`${idPrefix}-phone`}
        label="Phone"
        error={errors.phone}
        className="sm:col-span-3"
      >
        <Input
          id={`${idPrefix}-phone`}
          type="tel"
          value={address.phone}
          onChange={(event) => onChange("phone", event.target.value)}
          autoComplete={`${autoCompletePrefix} tel`}
          required
          disabled={disabled}
          aria-invalid={Boolean(errors.phone)}
          aria-describedby={errors.phone ? `${idPrefix}-phone-error` : undefined}
          className={cn(invalidClass(errors.phone))}
        />
      </Field>
      <Field
        id={`${idPrefix}-country`}
        label="Country"
        error={errors.country}
        className="sm:col-span-3"
      >
        <Select
          id={`${idPrefix}-country`}
          value={address.country}
          onChange={(event) => onChange("country", event.target.value)}
          autoComplete={`${autoCompletePrefix} country`}
          required
          disabled={disabled}
          aria-invalid={Boolean(errors.country)}
          aria-describedby={errors.country ? `${idPrefix}-country-error` : undefined}
          className={cn(invalidClass(errors.country))}
        >
          {countries.map((country) => (
            <option key={country.code} value={country.code}>
              {country.name}
            </option>
          ))}
        </Select>
      </Field>
    </div>
  );
}
