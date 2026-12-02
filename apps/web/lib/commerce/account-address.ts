import {
  addressFromPortal,
  countriesForAddress,
  emptyCheckoutAddress,
} from "@/lib/checkout/address";
import type { PortalAddress } from "./types";

export const ACCOUNT_ADDRESS_FIELDS = [
  { name: "firstName", label: "First name", auto: "given-name", required: true },
  { name: "lastName", label: "Last name", auto: "family-name", required: true },
  { name: "company", label: "Company", auto: "organization", required: false },
  { name: "address1", label: "Street address", auto: "address-line1", required: true },
  { name: "address2", label: "Apartment, suite, etc.", auto: "address-line2", required: false },
  { name: "city", label: "City", auto: "address-level2", required: true },
  { name: "state", label: "State / region", auto: "address-level1", required: true },
  { name: "postcode", label: "Postal code", auto: "postal-code", required: true },
  { name: "country", label: "Country", auto: "country", required: true },
  { name: "phone", label: "Phone", auto: "tel", required: false },
  { name: "email", label: "Email", auto: "email", required: false },
] as const satisfies ReadonlyArray<{
  name: keyof PortalAddress;
  label: string;
  auto: string;
  required: boolean;
}>;

export type AccountAddressField = (typeof ACCOUNT_ADDRESS_FIELDS)[number]["name"];
export type AccountAddressValues = Record<AccountAddressField, string>;

/**
 * Form values for a saved address. Country is normalized the way checkout
 * does it, so older free-text values ("USA", "United States") select a code.
 */
export function accountAddressValues(
  address: PortalAddress | null | undefined,
): AccountAddressValues {
  const country = addressFromPortal(address).country;
  return Object.fromEntries(
    ACCOUNT_ADDRESS_FIELDS.map((field) => [
      field.name,
      field.name === "country" ? country : (address?.[field.name] ?? "").trim(),
    ]),
  ) as AccountAddressValues;
}

/** Checkout's countries, plus a saved country outside that list so it is kept. */
export function accountCountryOptions(country: string) {
  return countriesForAddress(emptyCheckoutAddress({ country }));
}

/** No separate shipping address yet, or one identical to billing. */
export function shippingMatchesBilling(
  billing: PortalAddress | null | undefined,
  shipping: PortalAddress | null | undefined,
) {
  if (!shipping?.address1?.trim()) return true;
  const left = accountAddressValues(billing);
  const right = accountAddressValues(shipping);
  return ACCOUNT_ADDRESS_FIELDS.every(
    (field) => left[field.name].toLowerCase() === right[field.name].toLowerCase(),
  );
}
