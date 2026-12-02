import { expect, test } from "vitest";
import {
  accountAddressValues,
  accountCountryOptions,
  shippingMatchesBilling,
} from "../lib/commerce/account-address";
import type { PortalAddress } from "../lib/commerce/types";

const address = (overrides: Partial<PortalAddress> = {}): PortalAddress => ({
  firstName: "Ada",
  lastName: "Buyer",
  company: null,
  address1: "1 Main St",
  address2: null,
  city: "Austin",
  state: "TX",
  postcode: "78701",
  country: "US",
  email: null,
  phone: null,
  ...overrides,
});

test("historical free-text countries select the matching code", () => {
  for (const country of ["USA", "United States", " us ", "", null]) {
    expect(accountAddressValues(address({ country })).country).toBe("US");
  }
  expect(accountAddressValues(null)).toMatchObject({ firstName: "", country: "US" });
});

test("a saved country outside the list stays selectable so saving keeps it", () => {
  const values = accountAddressValues(address({ country: "Canada" }));
  expect(values.country).toBe("Canada");
  expect(accountCountryOptions(values.country).map((option) => option.code)).toEqual(["US", "Canada"]);
  expect(accountCountryOptions("US").map((option) => option.code)).toEqual(["US"]);
});

test("same as billing starts on when shipping is missing or identical", () => {
  expect(shippingMatchesBilling(address(), null)).toBe(true);
  expect(shippingMatchesBilling(null, null)).toBe(true);
  expect(shippingMatchesBilling(address(), address({ country: "USA", city: "austin" }))).toBe(true);
  expect(shippingMatchesBilling(address(), address({ address1: "9 Dock Rd" }))).toBe(false);
  expect(shippingMatchesBilling(address(), address({ phone: "5125550100" }))).toBe(false);
});
