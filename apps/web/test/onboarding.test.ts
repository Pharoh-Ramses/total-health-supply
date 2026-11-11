import { expect, test } from "vitest";

import { readRefusal, welcomeRedirect, type Member, type MemberStatus } from "../lib/members/onboarding";

const none: MemberStatus = { kind: "none" };

const ANSWERS = {
  name: "Lakeside Family Practice",
  licenseNumber: "MD-48213",
  licenseState: "TX",
  phone: "512-555-0142",
  address: { address1: "410 Lakeshore Dr", city: "Austin", state: "TX", postcode: "78704" },
  referral: { source: "colleague" as const },
};

function member(joinedHere: boolean): Member {
  return {
    kind: "member",
    client: { name: "Lakeside Family Practice", membership: "pending" },
    signup: joinedHere ? ANSWERS : null,
    saved: [],
    priceRequest: null,
  };
}

test("a shopper without a client starts at the practice form and cannot skip ahead", () => {
  expect(welcomeRedirect("practice", none)).toBeNull();
  expect(welcomeRedirect("products", none)).toBe("/welcome");
  expect(welcomeRedirect("pricing", none)).toBe("/welcome");
});

test("a member moves on from the practice form to saved products", () => {
  expect(welcomeRedirect("practice", member(true))).toBe("/welcome/products");
  expect(welcomeRedirect("products", member(true))).toBeNull();
  expect(welcomeRedirect("pricing", member(false))).toBeNull();
});

test("only the member whose signup created the client may reopen the practice form to edit it", () => {
  expect(welcomeRedirect("practice", member(true), { edit: true })).toBeNull();
  expect(welcomeRedirect("practice", member(false), { edit: true })).toBe("/welcome/products");
});

test("a backend refusal reads as its code, message, and field", () => {
  expect(
    readRefusal({ data: { code: "invalid_signup", field: "address.postcode", message: "Enter a 5-digit ZIP code." } }),
  ).toEqual({ code: "invalid_signup", field: "address.postcode", message: "Enter a 5-digit ZIP code." });
  expect(readRefusal({ data: { code: "already_member", message: "You already order for a client." } })).toEqual({
    code: "already_member",
    message: "You already order for a client.",
  });
  expect(readRefusal(new Error("network"))).toBeNull();
  expect(readRefusal({ data: "Server Error" })).toBeNull();
});
