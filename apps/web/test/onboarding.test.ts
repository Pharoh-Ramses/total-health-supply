import { expect, test } from "vitest";
import type { Id } from "@ths/backend/dataModel";
import { LICENSE_DOCUMENT_MAX_BYTES, type RxStanding, type ShopperLicense } from "@ths/backend/licenses";

import {
  readRefusal,
  welcomeRedirect,
  type JoinRequested,
  type Member,
  type MemberStatus,
} from "../lib/members/onboarding";
import {
  documentInputs,
  licenseFileProblem,
  readRxRequest,
  readSignupRx,
  RX_FIELDS,
  rxSummary,
  SIGNUP_RX_CHOICE,
  signupRxPrompt,
  withRxField,
} from "../lib/members/prescription";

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

const NO_RX: RxStanding = { approved: [], requested: [], expired: [], closed: [], todo: null, history: null };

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

const DOCUMENT = {
  key: "license-documents/user_2abc/0f8fad5b-d9cb-469f-a165-70867728950e",
  name: "tx-license.pdf",
  contentType: "application/pdf",
  size: 48_213,
};

function form(fields: Record<string, string>, document?: typeof DOCUMENT): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  for (const field of document ? documentInputs(document) : []) data.set(field.name, field.value);
  return data;
}

test("the practice form asks for prescription access only when the applicant says yes", () => {
  expect(readSignupRx(form({ [RX_FIELDS.practitioner]: "Dr. Morgan Patel" }))).toBeUndefined();
  expect(
    readSignupRx(form({ [SIGNUP_RX_CHOICE]: "no", [RX_FIELDS.practitioner]: "Dr. Morgan Patel" }, DOCUMENT)),
  ).toBeUndefined();
  expect(readSignupRx(form({ [SIGNUP_RX_CHOICE]: "yes", [RX_FIELDS.practitioner]: "Dr. Morgan Patel" }))).toEqual({
    practitioner: "Dr. Morgan Patel",
  });
  expect(
    readSignupRx(form({ [SIGNUP_RX_CHOICE]: "yes", [RX_FIELDS.practitioner]: "Dr. Morgan Patel" }, DOCUMENT)),
  ).toEqual({ practitioner: "Dr. Morgan Patel", document: DOCUMENT });
});

test("a document that never finished uploading is left out of the request", () => {
  const data = form({ [SIGNUP_RX_CHOICE]: "yes", [RX_FIELDS.practitioner]: "Dr. Morgan Patel" }, DOCUMENT);
  data.set(`${RX_FIELDS.document}.key`, "");
  expect(readSignupRx(data)).toEqual({ practitioner: "Dr. Morgan Patel" });
});

test("the membership page's request form reads the state, license, practitioner, and document", () => {
  expect(
    readRxRequest(
      form(
        { [RX_FIELDS.state]: "TX", [RX_FIELDS.number]: "MD-48213", [RX_FIELDS.practitioner]: "Dr. Morgan Patel" },
        DOCUMENT,
      ),
    ),
  ).toEqual({ state: "TX", number: "MD-48213", practitioner: "Dr. Morgan Patel", document: DOCUMENT });
  expect(readRxRequest(form({ [RX_FIELDS.state]: "TX" }))).toEqual({ state: "TX", number: "", practitioner: "" });
});

test("a license file must be a PDF or image of at most 10 MB before it uploads", () => {
  expect(licenseFileProblem({ type: "application/pdf", size: 48_213 })).toBeNull();
  expect(licenseFileProblem({ type: "image/png", size: LICENSE_DOCUMENT_MAX_BYTES })).toBeNull();
  expect(licenseFileProblem({ type: "image/png", size: LICENSE_DOCUMENT_MAX_BYTES + 1 })).not.toBeNull();
  expect(licenseFileProblem({ type: "text/plain", size: 120 })).not.toBeNull();
  expect(licenseFileProblem({ type: "image/heic", size: 120 })).not.toBeNull();
  expect(licenseFileProblem({ type: "application/pdf", size: 0 })).not.toBeNull();
});

test("a license refusal lands on the field it is about", () => {
  expect(withRxField({ code: "invalid_practitioner", message: "Enter the licensed practitioner's name." })).toEqual({
    code: "invalid_practitioner",
    message: "Enter the licensed practitioner's name.",
    field: RX_FIELDS.practitioner,
  });
  expect(withRxField({ code: "invalid_state", message: "Choose a state." }).field).toBe(RX_FIELDS.state);
  expect(withRxField({ code: "invalid_signup", message: "Enter a 5-digit ZIP code.", field: "address.postcode" }).field).toBe(
    "address.postcode",
  );
  expect(withRxField({ code: "already_approved", message: "Already approved." }).field).toBeUndefined();
});

const TODAY = "2026-12-03";
const AT = Date.UTC(2026, 11, 1, 18);

function license(state: string, review: ShopperLicense["review"]): ShopperLicense {
  return { state, number: "MD-48213", practitioner: "Dr. Morgan Patel", document: null, review };
}

test("editing the practice shows a request or approval on file instead of asking again", () => {
  const requested = license("TX", { status: "requested", at: AT });
  expect(signupRxPrompt([requested], "TX", TODAY)).toMatchObject({ kind: "on_file", review: { status: "requested" } });

  const current = license("TX", { status: "verified", at: AT, expiresOn: TODAY });
  expect(signupRxPrompt([current], "TX", TODAY)).toMatchObject({ kind: "on_file", review: { status: "verified" } });
});

test("editing the practice asks again after a decline, a revocation, or an expiry, and shows why", () => {
  const declined = license("TX", { status: "declined", at: AT, reason: "License number not found." });
  expect(signupRxPrompt([declined], "TX", TODAY)).toEqual({
    kind: "ask",
    state: "TX",
    previous: { status: "declined", at: AT, reason: "License number not found." },
  });

  const revoked = license("TX", { status: "revoked", at: AT, reason: "Board suspended the license." });
  expect(signupRxPrompt([revoked], "TX", TODAY)).toMatchObject({ kind: "ask", previous: { status: "revoked" } });

  const lapsed = license("TX", { status: "verified", at: AT, expiresOn: "2026-12-02" });
  expect(signupRxPrompt([lapsed], "TX", TODAY)).toMatchObject({
    kind: "ask",
    previous: { status: "expired", expiresOn: "2026-12-02" },
  });
});

test("a license state with nothing on file asks fresh, even when another state has a request", () => {
  const requested = license("TX", { status: "requested", at: AT });
  expect(signupRxPrompt([requested], "CA", TODAY)).toEqual({ kind: "ask", state: "CA", previous: null });
  expect(signupRxPrompt([], "", TODAY)).toEqual({ kind: "ask", state: "", previous: null });
});

test("the prescription step leads with a current approval, then a request waiting on staff", () => {
  const requested = license("CA", { status: "requested", at: AT });
  const approved = license("TX", { status: "verified", at: AT, expiresOn: "2027-12-31" });
  const declined = license("NV", { status: "declined", at: AT, reason: "Not a prescriber license." });

  expect(
    rxSummary([approved, requested], { ...NO_RX, approved: [{ state: "TX", expiresOn: "2027-12-31" }], requested: ["CA"] }, TODAY),
  ).toEqual({ tone: "done", label: "Approved" });
  expect(rxSummary([requested, declined], { ...NO_RX, requested: ["CA"], todo: "review_request" }, TODAY)).toEqual({
    tone: "current",
    label: "In review",
  });
  expect(rxSummary([declined], NO_RX, TODAY)).toEqual({ tone: "danger", label: "Declined" });
  expect(rxSummary([], { ...NO_RX, todo: "add_license", history: { orderCount: 12, lastOrderAt: AT } }, TODAY)).toEqual({
    tone: "warning",
    label: "License needed",
  });
  expect(rxSummary([], NO_RX, TODAY)).toEqual({ tone: "idle", label: "Not requested" });
});
