import { v, type Infer } from "convex/values";

import { companyKey, referralSourceV, type ClientMembership, type ClientSignup, type CompanyKey } from "./clients";

export const priceRequestStatusV = v.union(
  v.object({ kind: v.literal("open") }),
  v.object({ kind: v.literal("closed"), at: v.number(), by: v.string() }),
);
export type PriceRequestStatus = Infer<typeof priceRequestStatusV>;

/** The onboarding form as the shop sends it. `parseSignup` turns it into a trusted signup. */
export const signupInputV = v.object({
  name: v.string(),
  contactName: v.optional(v.string()),
  licenseNumber: v.string(),
  licenseState: v.string(),
  phone: v.string(),
  address: v.object({
    address1: v.string(),
    address2: v.optional(v.string()),
    city: v.string(),
    state: v.string(),
    postcode: v.string(),
  }),
  referral: v.object({ source: referralSourceV, detail: v.optional(v.string()) }),
});
export type SignupInput = Infer<typeof signupInputV>;

export type Signup = { name: string; key: CompanyKey } & Pick<
  ClientSignup,
  "contactName" | "licenseNumber" | "licenseState" | "phone" | "address" | "referral"
>;

export type SignupField =
  | "name"
  | "contactName"
  | "licenseNumber"
  | "licenseState"
  | "phone"
  | "address.address1"
  | "address.city"
  | "address.state"
  | "address.postcode"
  | "referral.detail";

export type SignupRefusal = { field: SignupField; message: string };

export const CONTACT_NAME_MAX = 120;
export const REFERRAL_DETAIL_MAX = 200;

/** The states and territories a practice or license can be in, by two-letter code. */
const US_STATE_NAMES: Readonly<Record<string, string>> = {
  AL: "Alabama",
  AK: "Alaska",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DE: "Delaware",
  DC: "District of Columbia",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  IA: "Iowa",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  ME: "Maine",
  MD: "Maryland",
  MA: "Massachusetts",
  MI: "Michigan",
  MN: "Minnesota",
  MS: "Mississippi",
  MO: "Missouri",
  MT: "Montana",
  NE: "Nebraska",
  NV: "Nevada",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NY: "New York",
  NC: "North Carolina",
  ND: "North Dakota",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VT: "Vermont",
  VA: "Virginia",
  WA: "Washington",
  WV: "West Virginia",
  WI: "Wisconsin",
  WY: "Wyoming",
  AS: "American Samoa",
  GU: "Guam",
  MP: "Northern Mariana Islands",
  PR: "Puerto Rico",
  VI: "U.S. Virgin Islands",
};

export const US_STATES: ReadonlySet<string> = new Set(Object.keys(US_STATE_NAMES));

/** "TX" as "Texas". An unknown code comes back unchanged. */
export function stateName(code: string): string {
  return US_STATE_NAMES[code] ?? code;
}

const US_ZIP = /^\d{5}(-\d{4})?$/;

export function splitContactName(name: string | undefined): { firstName?: string; lastName?: string } {
  const trimmed = name?.trim() ?? "";
  if (!trimmed) return {};
  const space = trimmed.indexOf(" ");
  if (space === -1) return { firstName: trimmed };
  const lastName = trimmed.slice(space + 1).trim();
  return { firstName: trimmed.slice(0, space), ...(lastName ? { lastName } : {}) };
}

export function parseSignup(input: SignupInput): { ok: true; signup: Signup } | ({ ok: false } & SignupRefusal) {
  const refuse = (field: SignupField, message: string) => ({ ok: false as const, field, message });
  const name = input.name.trim();
  const contactName = input.contactName?.trim() ?? "";
  const licenseNumber = input.licenseNumber.trim();
  const licenseState = input.licenseState.trim().toUpperCase();
  const phone = input.phone.trim();
  const address1 = input.address.address1.trim();
  const address2 = input.address.address2?.trim() ?? "";
  const city = input.address.city.trim();
  const state = input.address.state.trim().toUpperCase();
  const postcode = input.address.postcode.trim();
  const detail = input.referral.detail?.trim() ?? "";
  const keepsDetail = input.referral.source === "other" || input.referral.source === "event";

  const key = companyKey(name);
  if (key === null) return refuse("name", "Enter the practice name.");
  if (contactName.length > CONTACT_NAME_MAX) {
    return refuse("contactName", `Keep this under ${CONTACT_NAME_MAX} characters.`);
  }
  if (licenseNumber === "") return refuse("licenseNumber", "Enter the practice's license number.");
  if (!US_STATES.has(licenseState)) return refuse("licenseState", "Choose the state that issued the license.");
  if (phone === "") return refuse("phone", "Enter a phone number.");
  if (address1 === "") return refuse("address.address1", "Enter the street address.");
  if (city === "") return refuse("address.city", "Enter the city.");
  if (!US_STATES.has(state)) return refuse("address.state", "Choose a US state.");
  if (!US_ZIP.test(postcode)) return refuse("address.postcode", "Enter a 5-digit ZIP code.");
  if (keepsDetail && detail.length > REFERRAL_DETAIL_MAX) {
    return refuse("referral.detail", `Keep this under ${REFERRAL_DETAIL_MAX} characters.`);
  }

  return {
    ok: true,
    signup: {
      name,
      key,
      ...(contactName ? { contactName } : {}),
      licenseNumber,
      licenseState,
      phone,
      address: { address1, ...(address2 ? { address2 } : {}), city, state, postcode, country: "US" },
      referral: { source: input.referral.source, ...(keepsDetail && detail ? { detail } : {}) },
    },
  };
}

export type JoinPlan<C> = { kind: "create" } | { kind: "update"; clientId: C } | { kind: "refuse" };

/**
 * A person updates the client their own signup created. Any other client
 * refuses, because joining never hands a person a client they did not create.
 */
export function joinPlan<C>(memberships: ReadonlyArray<ClientMembership<C>>): JoinPlan<C> {
  const own = memberships.find((member) => member.via === "signup");
  if (own) return { kind: "update", clientId: own.clientId };
  return memberships.length > 0 ? { kind: "refuse" } : { kind: "create" };
}

export function sameSkuSet<S extends string>(a: ReadonlyArray<S>, b: ReadonlyArray<S>): boolean {
  const held = new Set(a);
  return held.size === new Set(b).size && b.every((id) => held.has(id));
}
