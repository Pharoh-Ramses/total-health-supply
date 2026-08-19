import type { Address as SquareAddress } from "square";

import type { PortalAddress } from "@/lib/payload/commerce-types";

export type CheckoutAddress = {
  firstName: string;
  lastName: string;
  company: string;
  address1: string;
  address2: string;
  city: string;
  state: string;
  postcode: string;
  country: string;
  phone: string;
};

export type CheckoutAddressErrors = Partial<Record<keyof CheckoutAddress, string>>;

export const US_STATES: Array<{ code: string; name: string }> = [
  { code: "AL", name: "Alabama" },
  { code: "AK", name: "Alaska" },
  { code: "AZ", name: "Arizona" },
  { code: "AR", name: "Arkansas" },
  { code: "CA", name: "California" },
  { code: "CO", name: "Colorado" },
  { code: "CT", name: "Connecticut" },
  { code: "DE", name: "Delaware" },
  { code: "DC", name: "District of Columbia" },
  { code: "FL", name: "Florida" },
  { code: "GA", name: "Georgia" },
  { code: "HI", name: "Hawaii" },
  { code: "ID", name: "Idaho" },
  { code: "IL", name: "Illinois" },
  { code: "IN", name: "Indiana" },
  { code: "IA", name: "Iowa" },
  { code: "KS", name: "Kansas" },
  { code: "KY", name: "Kentucky" },
  { code: "LA", name: "Louisiana" },
  { code: "ME", name: "Maine" },
  { code: "MD", name: "Maryland" },
  { code: "MA", name: "Massachusetts" },
  { code: "MI", name: "Michigan" },
  { code: "MN", name: "Minnesota" },
  { code: "MS", name: "Mississippi" },
  { code: "MO", name: "Missouri" },
  { code: "MT", name: "Montana" },
  { code: "NE", name: "Nebraska" },
  { code: "NV", name: "Nevada" },
  { code: "NH", name: "New Hampshire" },
  { code: "NJ", name: "New Jersey" },
  { code: "NM", name: "New Mexico" },
  { code: "NY", name: "New York" },
  { code: "NC", name: "North Carolina" },
  { code: "ND", name: "North Dakota" },
  { code: "OH", name: "Ohio" },
  { code: "OK", name: "Oklahoma" },
  { code: "OR", name: "Oregon" },
  { code: "PA", name: "Pennsylvania" },
  { code: "RI", name: "Rhode Island" },
  { code: "SC", name: "South Carolina" },
  { code: "SD", name: "South Dakota" },
  { code: "TN", name: "Tennessee" },
  { code: "TX", name: "Texas" },
  { code: "UT", name: "Utah" },
  { code: "VT", name: "Vermont" },
  { code: "VA", name: "Virginia" },
  { code: "WA", name: "Washington" },
  { code: "WV", name: "West Virginia" },
  { code: "WI", name: "Wisconsin" },
  { code: "WY", name: "Wyoming" },
];

export const CHECKOUT_COUNTRIES: Array<{ code: string; name: string }> = [
  { code: "US", name: "United States" },
];

const US_STATE_CODES = new Set(US_STATES.map((state) => state.code));
const US_STATE_BY_NAME = new Map(
  US_STATES.map((state) => [state.name.toLowerCase(), state.code]),
);

function normalizeCountry(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return "US";
  }

  const compact = trimmed.toUpperCase().replace(/[^A-Z]/g, "");
  if (compact === "US" || compact === "USA" || compact === "UNITEDSTATES") {
    return "US";
  }

  return trimmed.length === 2 ? trimmed.toUpperCase() : trimmed;
}

function normalizeState(value: string, country: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return "";
  }

  const upper = trimmed.toUpperCase();
  if (country !== "US") {
    return upper.length === 2 ? upper : trimmed;
  }

  if (US_STATE_CODES.has(upper)) {
    return upper;
  }

  return US_STATE_BY_NAME.get(trimmed.toLowerCase()) ?? upper;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const US_POSTCODE_PATTERN = /^\d{5}(?:-\d{4})?$/;

export const ADDRESS_KEYS: Array<keyof CheckoutAddress> = [
  "firstName",
  "lastName",
  "company",
  "address1",
  "address2",
  "city",
  "state",
  "postcode",
  "country",
  "phone",
];

export function emptyCheckoutAddress(
  overrides: Partial<CheckoutAddress> = {},
): CheckoutAddress {
  return {
    firstName: "",
    lastName: "",
    company: "",
    address1: "",
    address2: "",
    city: "",
    state: "",
    postcode: "",
    country: "US",
    phone: "",
    ...overrides,
  };
}

function readText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function parseCheckoutAddress(value: unknown): CheckoutAddress | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  const record = value as Record<string, unknown>;
  const country = normalizeCountry(readText(record.country));
  return {
    firstName: readText(record.firstName),
    lastName: readText(record.lastName),
    company: readText(record.company),
    address1: readText(record.address1),
    address2: readText(record.address2),
    city: readText(record.city),
    state: normalizeState(readText(record.state), country),
    postcode: readText(record.postcode),
    country,
    phone: readText(record.phone),
  };
}

export function addressFromPortal(
  address: PortalAddress | null | undefined,
  fallback: Partial<CheckoutAddress> = {},
): CheckoutAddress {
  const country = normalizeCountry(
    address?.country?.trim() || fallback.country || "US",
  );

  return emptyCheckoutAddress({
    ...fallback,
    firstName: address?.firstName?.trim() || fallback.firstName || "",
    lastName: address?.lastName?.trim() || fallback.lastName || "",
    company: address?.company?.trim() || fallback.company || "",
    address1: address?.address1?.trim() || fallback.address1 || "",
    address2: address?.address2?.trim() || fallback.address2 || "",
    city: address?.city?.trim() || fallback.city || "",
    state: normalizeState(
      address?.state?.trim() || fallback.state || "",
      country,
    ),
    postcode: address?.postcode?.trim() || fallback.postcode || "",
    country,
    phone: address?.phone?.trim() || fallback.phone || "",
  });
}

export function hasStreetAddress(address: CheckoutAddress): boolean {
  return address.address1.trim().length > 0;
}

export function checkoutAddressesEqual(
  left: CheckoutAddress,
  right: CheckoutAddress,
): boolean {
  return ADDRESS_KEYS.every(
    (key) => left[key].trim().toLowerCase() === right[key].trim().toLowerCase(),
  );
}

export function normalizePhoneForSquare(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) {
    return `+1${digits}`;
  }
  if (digits.length === 11 && digits.startsWith("1")) {
    return `+${digits}`;
  }
  if (digits.length >= 9 && digits.length <= 16 && phone.trim().startsWith("+")) {
    return `+${digits}`;
  }
  return null;
}

export function validateCheckoutEmail(email: string): string | null {
  const value = email.trim();
  if (!value) {
    return "Enter an email address.";
  }
  if (!EMAIL_PATTERN.test(value)) {
    return "Enter a valid email address.";
  }
  return null;
}

export function validateCheckoutAddress(
  address: CheckoutAddress,
): CheckoutAddressErrors {
  const errors: CheckoutAddressErrors = {};

  if (!address.firstName) {
    errors.firstName = "Enter a first name.";
  }
  if (!address.lastName) {
    errors.lastName = "Enter a last name.";
  }
  if (!address.address1) {
    errors.address1 = "Enter a street address.";
  }
  if (!address.city) {
    errors.city = "Enter a city.";
  }
  if (!address.country) {
    errors.country = "Select a country.";
  }

  if (address.country === "US") {
    if (!US_STATE_CODES.has(address.state)) {
      errors.state = "Select a state.";
    }
    if (!US_POSTCODE_PATTERN.test(address.postcode)) {
      errors.postcode = "Enter a 5-digit ZIP code.";
    }
  } else {
    if (!address.state) {
      errors.state = "Enter a state or region.";
    }
    if (!address.postcode) {
      errors.postcode = "Enter a postal code.";
    }
  }

  if (!address.phone) {
    errors.phone = "Enter a phone number.";
  } else if (!normalizePhoneForSquare(address.phone)) {
    errors.phone = "Enter a valid phone number.";
  }

  return errors;
}

export function firstCheckoutAddressErrorKey(
  errors: CheckoutAddressErrors,
): keyof CheckoutAddress | null {
  for (const key of ADDRESS_KEYS) {
    if (errors[key]) {
      return key;
    }
  }
  return null;
}

export function firstCheckoutAddressError(
  errors: CheckoutAddressErrors,
): string | null {
  const key = firstCheckoutAddressErrorKey(errors);
  return key ? errors[key] ?? null : null;
}

export function checkoutAddressFieldId(
  prefix: "shipping" | "billing",
  key: keyof CheckoutAddress,
): string {
  const suffixes: Record<keyof CheckoutAddress, string> = {
    firstName: "first-name",
    lastName: "last-name",
    company: "company",
    address1: "address1",
    address2: "address2",
    city: "city",
    state: "state",
    postcode: "postcode",
    country: "country",
    phone: "phone",
  };

  return `${prefix}-${suffixes[key]}`;
}

export function toPayloadAddress(address: CheckoutAddress, email: string) {
  return {
    firstName: address.firstName,
    lastName: address.lastName,
    company: address.company || undefined,
    address1: address.address1,
    address2: address.address2 || undefined,
    city: address.city,
    state: address.state,
    postcode: address.postcode,
    country: address.country,
    email: email || undefined,
    phone: address.phone || undefined,
  };
}

export function toSquareAddress(address: CheckoutAddress): SquareAddress {
  return {
    firstName: address.firstName,
    lastName: address.lastName,
    addressLine1: address.address1,
    addressLine2: address.address2 || undefined,
    locality: address.city,
    administrativeDistrictLevel1: address.state,
    postalCode: address.postcode,
    country: address.country as SquareAddress["country"],
  };
}

export function toSquareBillingContact(
  address: CheckoutAddress,
  email: string,
): {
  givenName: string;
  familyName?: string;
  email?: string;
  phone?: string;
  addressLines: string[];
  city: string;
  state: string;
  postalCode: string;
  countryCode: string;
} {
  return {
    givenName: address.firstName,
    familyName: address.lastName || undefined,
    email: email || undefined,
    phone: normalizePhoneForSquare(address.phone) ?? undefined,
    addressLines: [address.address1, address.address2].filter(Boolean),
    city: address.city,
    state: address.state,
    postalCode: address.postcode,
    countryCode: address.country || "US",
  };
}

export function countriesForAddress(address: CheckoutAddress) {
  const extra = address.country;
  if (!extra || CHECKOUT_COUNTRIES.some((country) => country.code === extra)) {
    return CHECKOUT_COUNTRIES;
  }

  return [...CHECKOUT_COUNTRIES, { code: extra, name: extra }];
}
