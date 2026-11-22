import { expect, test } from "vitest";

import {
  CONTACT_NAME_MAX,
  joinPlan,
  parseSignup,
  sameSkuSet,
  splitContactName,
  type SignupInput,
} from "./members";

const form: SignupInput = {
  name: "  Bright Smiles Dental, PLLC ",
  licenseNumber: " D-12345 ",
  licenseState: " tx",
  phone: " (512) 555-0100 ",
  address: { address1: " 1 Main St ", address2: "  ", city: " Austin ", state: "tx ", postcode: " 78701 " },
  referral: { source: "search", detail: "ignored" },
};

const edited = (patch: Partial<SignupInput>, address: Partial<SignupInput["address"]> = {}): SignupInput => ({
  ...form,
  ...patch,
  address: { ...form.address, ...address },
});

test("a valid form comes back trimmed, upper-cased state codes, a US address, and no detail for a source that keeps none", () => {
  expect(parseSignup(form)).toEqual({
    ok: true,
    signup: {
      name: "Bright Smiles Dental, PLLC",
      key: "brightsmilesdental",
      licenseNumber: "D-12345",
      licenseState: "TX",
      phone: "(512) 555-0100",
      address: { address1: "1 Main St", city: "Austin", state: "TX", postcode: "78701", country: "US" },
      referral: { source: "search" },
    },
  });
});

test("an event or other referral keeps its trimmed detail, and an empty one is dropped", () => {
  const event = parseSignup(edited({ referral: { source: "event", detail: "  Dental expo 2026 " } }));
  expect(event).toMatchObject({ ok: true, signup: { referral: { source: "event", detail: "Dental expo 2026" } } });
  const blank = parseSignup(edited({ referral: { source: "other", detail: "   " } }));
  expect(blank.ok && blank.signup.referral).toEqual({ source: "other" });
  expect(parseSignup(edited({}, { address2: " Suite 4 ", postcode: "78701-1234" }))).toMatchObject({
    ok: true,
    signup: { address: { address2: "Suite 4", postcode: "78701-1234" } },
  });
});

test("each required or malformed field is refused by name", () => {
  const cases: Array<[SignupInput, string]> = [
    [edited({ name: "   " }), "name"],
    [edited({ name: " LLC " }), "name"],
    [edited({ licenseNumber: " " }), "licenseNumber"],
    [edited({ licenseState: "Texas" }), "licenseState"],
    [edited({ licenseState: "ZZ" }), "licenseState"],
    [edited({ phone: "" }), "phone"],
    [edited({}, { address1: " " }), "address.address1"],
    [edited({}, { city: "" }), "address.city"],
    [edited({}, { state: "ON" }), "address.state"],
    [edited({}, { postcode: "7870" }), "address.postcode"],
    [edited({}, { postcode: "K1A 0B1" }), "address.postcode"],
    [edited({ referral: { source: "other", detail: "x".repeat(201) } }), "referral.detail"],
  ];
  for (const [input, field] of cases) expect(parseSignup(input), field).toMatchObject({ ok: false, field });
  expect(parseSignup(edited({ referral: { source: "other", detail: "x".repeat(200) } })).ok).toBe(true);
  expect(parseSignup(edited({ referral: { source: "search", detail: "x".repeat(500) } })).ok).toBe(true);
});

test("joining updates the person's own signup client, refuses any other client, and otherwise creates one", () => {
  expect(joinPlan([])).toEqual({ kind: "create" });
  expect(joinPlan([{ clientId: "b", via: "staff", at: 2 }, { clientId: "a", via: "signup", at: 1 }])).toEqual({ kind: "update", clientId: "a" });
  expect(joinPlan([{ clientId: "a", via: "order_history", at: null }])).toEqual({ kind: "refuse" });
  expect(joinPlan([{ clientId: "a", via: "invite", at: 1 }])).toEqual({ kind: "refuse" });
});

test("two SKU lists are the same set regardless of order", () => {
  expect(sameSkuSet(["a", "b"], ["b", "a"])).toBe(true);
  expect(sameSkuSet(["a", "b"], ["a"])).toBe(false);
  expect(sameSkuSet(["a"], ["a", "b"])).toBe(false);
});

test("contactName is optional, trimmed, omitted when blank, and capped at CONTACT_NAME_MAX", () => {
  const withName = parseSignup(edited({ contactName: "  Dr. Ada Lovelace  " }));
  expect(withName).toMatchObject({ ok: true, signup: { contactName: "Dr. Ada Lovelace" } });

  const blank = parseSignup(edited({ contactName: "   " }));
  expect(blank.ok && "contactName" in blank.signup).toBe(false);

  const exactMax = parseSignup(edited({ contactName: "a".repeat(CONTACT_NAME_MAX) }));
  expect(exactMax.ok).toBe(true);

  const tooLong = parseSignup(edited({ contactName: "a".repeat(CONTACT_NAME_MAX + 1) }));
  expect(tooLong).toMatchObject({ ok: false, field: "contactName" });
});

test("splitContactName splits on the first space and drops blank values", () => {
  expect(splitContactName(undefined)).toEqual({});
  expect(splitContactName("   ")).toEqual({});
  expect(splitContactName("Ada")).toEqual({ firstName: "Ada" });
  expect(splitContactName("Ada Lovelace")).toEqual({ firstName: "Ada", lastName: "Lovelace" });
  expect(splitContactName("  Dr.   Ada Lovelace  ")).toEqual({ firstName: "Dr.", lastName: "Ada Lovelace" });
});
