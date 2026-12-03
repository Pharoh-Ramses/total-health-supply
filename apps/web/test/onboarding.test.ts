import { expect, test } from "vitest";
import type { Id } from "@ths/backend/dataModel";
import type { RxStanding } from "@ths/backend/licenses";

import {
  readRefusal,
  welcomeRedirect,
  type JoinRequested,
  type Member,
  type MemberStatus,
} from "../lib/members/onboarding";

const none: MemberStatus = { kind: "none" };

const joinRequested: JoinRequested = {
  kind: "join_requested",
  practices: [
    {
      clientId: "client_1" as Id<"clients">,
      name: "Lakeside Family Practice",
      requestedAt: 1_700_000_000_000,
    },
  ],
};

const ANSWERS = {
  name: "Lakeside Family Practice",
  contactName: "Dr. Morgan Patel",
  licenseNumber: "MD-48213",
  licenseState: "TX",
  phone: "512-555-0142",
  address: { address1: "410 Lakeshore Dr", city: "Austin", state: "TX", postcode: "78704" },
  referral: { source: "colleague" as const },
};

const NO_RX: RxStanding = { approved: [], requested: [], todo: null, history: null };

function member({
  via = "signup",
  membership = "pending",
  hasSignup = via === "signup",
  declineReason = null,
}: {
  via?: Member["via"];
  membership?: Member["client"]["membership"];
  hasSignup?: boolean;
  declineReason?: string | null;
} = {}): Member {
  return {
    kind: "member",
    via,
    client: {
      name: "Lakeside Family Practice",
      membership,
      declineReason,
      receivedAt: 1_700_000_000_000,
      membershipAt: 1_700_000_000_000,
    },
    signup: hasSignup ? ANSWERS : null,
    saved: [],
    priceRequest: null,
    rx: { standing: NO_RX, licenses: [] },
  };
}

test("a shopper without a client starts at the practice form and cannot skip ahead", () => {
  expect(welcomeRedirect("practice", none)).toBeNull();
  expect(welcomeRedirect("products", none)).toBe("/welcome");
  expect(welcomeRedirect("pricing", none)).toBe("/welcome");
});

test("a shopper with a pending domain join request stays on step 1 and cannot skip ahead", () => {
  expect(welcomeRedirect("practice", joinRequested)).toBeNull();
  expect(welcomeRedirect("practice", joinRequested, { startNew: true })).toBeNull();
  expect(welcomeRedirect("products", joinRequested)).toBe("/welcome");
  expect(welcomeRedirect("pricing", joinRequested)).toBe("/welcome");
});

test("non-signup members go straight to the account on every onboarding step", () => {
  for (const via of ["invite", "request", "staff", "order_history"] as const) {
    const invited = member({ via, membership: "pending", hasSignup: false });
    expect(welcomeRedirect("practice", invited)).toBe("/account");
    expect(welcomeRedirect("practice", invited, { edit: true })).toBe("/account");
    expect(welcomeRedirect("products", invited)).toBe("/account");
    expect(welcomeRedirect("pricing", invited)).toBe("/account");
  }
});

test("an approved signup member goes to the account unless editing their practice details", () => {
  const approved = member({ via: "signup", membership: "approved", hasSignup: true });
  expect(welcomeRedirect("practice", approved)).toBe("/account");
  expect(welcomeRedirect("products", approved)).toBe("/account");
  expect(welcomeRedirect("pricing", approved)).toBe("/account");
  expect(welcomeRedirect("practice", approved, { edit: true })).toBeNull();

  const approvedWithoutSignup = member({ via: "signup", membership: "approved", hasSignup: false });
  expect(welcomeRedirect("practice", approvedWithoutSignup, { edit: true })).toBe("/account");
});

test("a pending signup member moves from step 1 to saved products unless editing", () => {
  const pending = member({ via: "signup", membership: "pending", hasSignup: true });
  expect(welcomeRedirect("practice", pending)).toBe("/welcome/products");
  expect(welcomeRedirect("products", pending)).toBeNull();
  expect(welcomeRedirect("pricing", pending)).toBeNull();
  expect(welcomeRedirect("practice", pending, { edit: true })).toBeNull();

  const pendingWithoutSignup = member({ via: "signup", membership: "pending", hasSignup: false });
  expect(welcomeRedirect("practice", pendingWithoutSignup, { edit: true })).toBe("/welcome/products");
});

test("a declined signup member can reopen step 1 to edit and reapply", () => {
  const declined = member({
    via: "signup",
    membership: "declined",
    hasSignup: true,
    declineReason: "License number could not be verified.",
  });
  expect(welcomeRedirect("practice", declined, { edit: true })).toBeNull();
  expect(welcomeRedirect("practice", declined)).toBe("/welcome/products");
  expect(welcomeRedirect("products", declined)).toBeNull();
  expect(welcomeRedirect("pricing", declined)).toBeNull();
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
