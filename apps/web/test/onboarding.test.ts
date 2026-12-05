import { expect, test } from "vitest";
import type { Id } from "@ths/backend/dataModel";
import {
  LICENSE_DOCUMENT_MAX_BYTES,
  MEMBERSHIP_DECLINED_RX_REASON,
  type RxStanding,
  type ShopperLicense,
} from "@ths/backend/licenses";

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
  readRxRenew,
  readRxRequest,
  readSignupResume,
  readSignupRx,
  RX_FIELDS,
  RX_REMOVE_DOCUMENT,
  rxNotices,
  rxRow,
  rxRows,
  rxSummary,
  SIGNUP_RX_CHOICE,
  SIGNUP_RX_FIELDS,
  SIGNUP_RX_RESUME,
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

const NO_RX: RxStanding = { approved: [], requested: [], renewing: [], renewalDeclined: [], expired: [], closed: [], todo: null, history: null };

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

const SIGNUP_RX = {
  [SIGNUP_RX_CHOICE]: "yes",
  [SIGNUP_RX_FIELDS.practitioner]: "Dr. Morgan Patel",
  [SIGNUP_RX_FIELDS.state]: "OK",
  [SIGNUP_RX_FIELDS.number]: "OK-MD-77120",
};

test("the practice form asks for prescription access only when the applicant says yes", () => {
  expect(readSignupRx(form({ ...SIGNUP_RX, [SIGNUP_RX_CHOICE]: "" }))).toBeUndefined();
  expect(readSignupRx(form({ ...SIGNUP_RX, [SIGNUP_RX_CHOICE]: "no" }, DOCUMENT))).toBeUndefined();
  expect(readSignupRx(form(SIGNUP_RX))).toEqual({
    practitioner: "Dr. Morgan Patel",
    state: "OK",
    licenseNumber: "OK-MD-77120",
  });
  expect(readSignupRx(form(SIGNUP_RX, DOCUMENT))).toMatchObject({ document: DOCUMENT });
});

test("the practice form sends the prescriber license it shows, apart from the practice license", () => {
  const data = form({ ...SIGNUP_RX, licenseState: "TX", licenseNumber: "TX-MD-448213" });
  expect(readSignupRx(data)).toMatchObject({ state: "OK", licenseNumber: "OK-MD-77120" });
});

test("a document that never finished uploading is left out of the request", () => {
  const data = form(SIGNUP_RX, DOCUMENT);
  data.set(`${RX_FIELDS.document}.key`, "");
  expect(readSignupRx(data)).not.toHaveProperty("document");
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

test("a prescriber license refusal at signup lands on the prescriber fields, not the practice license", () => {
  expect(withRxField({ code: "invalid_state", message: "Choose a state." }, SIGNUP_RX_FIELDS).field).toBe("rx.state");
  expect(withRxField({ code: "invalid_number", message: "Enter it." }, SIGNUP_RX_FIELDS).field).toBe("rx.licenseNumber");
  expect(
    withRxField({ code: "invalid_signup", message: "Enter the license number.", field: "licenseNumber" }, SIGNUP_RX_FIELDS)
      .field,
  ).toBe("licenseNumber");
});

const TODAY = "2026-12-03";
const AT = Date.UTC(2026, 11, 1, 18);

function license(
  state: string,
  review: ShopperLicense["review"],
  renewal: ShopperLicense["renewal"] = null,
): ShopperLicense {
  return { state, number: "MD-48213", practitioner: "Dr. Morgan Patel", document: null, review, renewal };
}

test("editing the practice shows a request or approval on file instead of asking again", () => {
  const requested = license("OK", { status: "requested", at: AT });
  expect(signupRxPrompt([requested], "pending", TODAY)).toMatchObject({
    kind: "on_file",
    rows: [{ status: "in_review" }],
  });

  const current = license("TX", { status: "verified", at: AT, expiresOn: "2027-12-31" });
  const lastDay = license("NM", { status: "verified", at: AT, expiresOn: TODAY });
  expect(signupRxPrompt([current, lastDay], "approved", TODAY)).toMatchObject({
    kind: "on_file",
    rows: [{ status: "expiring" }, { status: "approved" }],
  });
});

test("editing the practice asks again after a decline, a revocation, or an expiry, starting from the latest", () => {
  const declined = license("TX", { status: "declined", at: AT, reason: "License number not found." });
  const revoked = license("OK", { status: "revoked", at: AT + 1, reason: "Board suspended the license." });
  expect(signupRxPrompt([declined, revoked], "approved", TODAY)).toMatchObject({
    kind: "ask",
    previous: { status: "revoked", reason: "Board suspended the license.", license: { state: "OK" } },
  });

  const lapsed = license("TX", { status: "verified", at: AT, expiresOn: "2026-12-02" });
  expect(signupRxPrompt([lapsed], "approved", TODAY)).toMatchObject({ kind: "ask", previous: { status: "expired" }, held: [], resume: false });
  expect(signupRxPrompt([], "pending", TODAY)).toEqual({ kind: "ask", previous: null, held: [], resume: false });
});

test("reapplying after a declined membership resumes every held request without showing a red Declined card", () => {
  const closedTx = license("TX", { status: "declined", at: AT + 10, reason: MEMBERSHIP_DECLINED_RX_REASON, cause: "membership" });
  const closedCo = license("CO", { status: "declined", at: AT, reason: MEMBERSHIP_DECLINED_RX_REASON, cause: "membership" });
  expect(signupRxPrompt([closedCo, closedTx], "declined", TODAY)).toEqual({
    kind: "ask",
    previous: null,
    held: [closedTx, closedCo],
    resume: true,
  });
  // Once the practice has reapplied without them, editing never shows a membership closure as a red Declined card.
  expect(signupRxPrompt([closedTx], "pending", TODAY)).toEqual({ kind: "ask", previous: null, held: [], resume: false });

  const refused = license("TX", { status: "declined", at: AT, reason: "License number not found." });
  expect(signupRxPrompt([refused], "declined", TODAY)).toMatchObject({ kind: "ask", previous: { status: "declined" }, held: [], resume: false });

  const resumeData = new FormData();
  resumeData.set(SIGNUP_RX_CHOICE, "yes");
  resumeData.append(SIGNUP_RX_RESUME, "CO");
  resumeData.append(SIGNUP_RX_RESUME, "OK");
  expect(readSignupResume(resumeData)).toEqual(["CO", "OK"]);
  resumeData.set(SIGNUP_RX_CHOICE, "no");
  expect(readSignupResume(resumeData)).toEqual([]);

  // Mixed state: verified TX stays on file while held CO stays selectable to reopen.
  const verifiedTx = license("TX", { status: "verified", at: AT + 20, expiresOn: "2027-12-31" });
  expect(signupRxPrompt([verifiedTx, closedCo], "declined", TODAY)).toMatchObject({
    kind: "on_file",
    rows: [{ status: "verified", license: { state: "TX" } }],
    held: [closedCo],
  });
  const mixedResumeData = new FormData();
  mixedResumeData.append(SIGNUP_RX_RESUME, "CO");
  expect(readSignupResume(mixedResumeData)).toEqual(["CO"]);

  // Expired prior license with a held renewal stays an explicit reopen checkbox (never seeds the expired credential into ask).
  const expiredHeldRenewal = license(
    "TX",
    { status: "verified", at: AT, expiresOn: "2026-11-30" },
    {
      number: "MD-48213-R2",
      practitioner: "Dr. Morgan Patel",
      document: { name: "renewed.pdf" },
      at: AT + 10,
      declined: { at: AT + 20, reason: "Your membership was revoked. Contact customer care to ask for prescription access again." },
    },
  );
  expect(signupRxPrompt([expiredHeldRenewal], "declined", TODAY)).toEqual({
    kind: "on_file",
    rows: [],
    held: [expiredHeldRenewal],
  });
  expect(rxRow(expiredHeldRenewal, "declined", TODAY)).toMatchObject({
    status: "on_hold",
    detail: "Your Texas license expired Nov 30, 2026. Your renewal request is on hold while your membership is declined.",
  });
});

test("each state reads its own status, what it means, and what the shopper can do", () => {
  const row = (
    review: ShopperLicense["review"],
    membership: "pending" | "approved" | "declined" = "approved",
    renewal: ShopperLicense["renewal"] = null,
  ) => rxRow(license("TX", review, renewal), membership, TODAY);

  expect(row({ status: "requested", at: AT })).toMatchObject({
    status: "in_review",
    detail: "Requested on Dec 1, 2026. We're verifying it with the Texas board, usually within one business day.",
    action: "update",
  });
  expect(row({ status: "verified", at: AT, expiresOn: "2027-12-31" })).toMatchObject({
    status: "approved",
    detail: "Valid until Dec 31, 2027. You can order prescription products for delivery to Texas.",
    action: "renew_current",
  });
  expect(row({ status: "verified", at: AT, expiresOn: "2026-12-20" })).toMatchObject({
    status: "expiring",
    detail: "Valid until Dec 20, 2026. Send your renewed license before then to keep ordering prescription products.",
    action: "renew_current",
  });
  expect(
    row({ status: "verified", at: AT, expiresOn: "2026-12-20" }, "approved", {
      number: "MD-48213",
      practitioner: "Dr. Morgan Patel",
      document: { name: "renewed.pdf" },
      at: Date.UTC(2026, 11, 4, 18),
      declined: null,
    }),
  ).toMatchObject({
    status: "renewing",
    detail: "Renewal in review, sent Dec 4, 2026. Your approval continues until Dec 20, 2026.",
    action: "update_renewal",
    reason: null,
  });
  // Pending renewal stays visible and editable even after the prior approval expires.
  expect(
    row({ status: "verified", at: AT, expiresOn: "2026-11-30" }, "approved", {
      number: "MD-48213",
      practitioner: "Dr. Morgan Patel",
      document: { name: "renewed.pdf" },
      at: Date.UTC(2026, 11, 1, 18),
      declined: null,
    }),
  ).toMatchObject({
    status: "renewing",
    detail: "Your Texas approval expired Nov 30, 2026. We're still reviewing the renewal you sent Dec 1, 2026.",
    action: "update_renewal",
    reason: null,
  });
  expect(
    row({ status: "verified", at: AT, expiresOn: "2026-12-20" }, "approved", {
      number: "MD-48213",
      practitioner: "Dr. Morgan Patel",
      document: null,
      at: Date.UTC(2026, 11, 4, 18),
      declined: { at: Date.UTC(2026, 11, 5, 18), reason: "Scan is cropped." },
    }),
  ).toMatchObject({
    status: "renewal_declined",
    reason: "Scan is cropped.",
    action: "renew_again",
  });
  // Declined renewal on an approval far from expiry explains itself instead of showing Approved + red note.
  expect(
    row({ status: "verified", at: AT, expiresOn: "2027-12-31" }, "approved", {
      number: "MD-48213",
      practitioner: "Dr. Morgan Patel",
      document: null,
      at: Date.UTC(2026, 11, 4, 18),
      declined: { at: Date.UTC(2026, 11, 5, 18), reason: "Scan is cropped." },
    }),
  ).toMatchObject({
    status: "renewal_declined",
    detail: "Valid until Dec 31, 2027. We could not verify the renewed license you sent Dec 4, 2026. Your current approval is unaffected.",
    reason: "Scan is cropped.",
    action: "renew_again",
  });
  // Declined renewal while membership is pending still surfaces the decline reason and Send again without claiming active access.
  expect(
    row({ status: "verified", at: AT, expiresOn: "2027-12-31" }, "pending", {
      number: "MD-48213-R2",
      practitioner: "Dr. Morgan Patel",
      document: null,
      at: Date.UTC(2026, 11, 4, 18),
      declined: { at: Date.UTC(2026, 11, 5, 18), reason: "Scan is cropped." },
    }),
  ).toMatchObject({
    status: "renewal_declined",
    detail:
      "Valid until Dec 31, 2027. We could not verify the renewed license you sent Dec 4, 2026. Your Texas license stays verified, and prescription access starts once your membership is approved.",
    reason: "Scan is cropped.",
    action: "renew_again",
  });
  // Expired prior license with a pending renewal while membership is pending requires BOTH membership approval and renewal verification.
  expect(
    row({ status: "verified", at: AT, expiresOn: "2026-11-30" }, "pending", {
      number: "MD-48213-R3",
      practitioner: "Dr. Morgan Patel",
      document: null,
      at: Date.UTC(2026, 11, 4, 18),
      declined: null,
    }),
  ).toMatchObject({
    status: "renewing",
    detail:
      "Your earlier Texas license expired Nov 30, 2026. We're reviewing the renewal you sent Dec 4, 2026. Prescription access starts once your membership is approved and we verify this renewal.",
    action: "update_renewal",
  });
  expect(
    row({ status: "verified", at: AT, expiresOn: "2026-11-30" }, "pending", {
      number: "MD-48213-R3",
      practitioner: "Dr. Morgan Patel",
      document: null,
      at: Date.UTC(2026, 11, 4, 18),
      declined: { at: Date.UTC(2026, 11, 5, 18), reason: "Scan is cropped." },
    }),
  ).toMatchObject({
    status: "expired",
    detail:
      "Expired on Nov 30, 2026. We could not verify the renewed license you sent Dec 4, 2026. Send a new license — prescription access starts once your membership is approved and we verify it.",
    reason: "Scan is cropped.",
    action: "renew",
  });
  const renewForm = new FormData();
  renewForm.set(RX_FIELDS.state, "TX");
  renewForm.set(RX_FIELDS.number, "MD-48213");
  renewForm.set(RX_FIELDS.practitioner, "Dr. Morgan Patel");
  renewForm.set(RX_REMOVE_DOCUMENT, "1");
  expect(readRxRenew(renewForm)).toMatchObject({ state: "TX", removeDocument: true });
  expect(row({ status: "verified", at: AT, expiresOn: "2026-11-30" })).toMatchObject({
    status: "expired",
    detail: "Expired on Nov 30, 2026. Send your renewed license to order prescription products again.",
    action: "renew",
  });
  expect(row({ status: "declined", at: AT, reason: "Not a prescriber license." })).toMatchObject({
    status: "declined",
    reason: "Not a prescriber license.",
    action: "again",
  });
  expect(row({ status: "declined", at: AT, reason: MEMBERSHIP_DECLINED_RX_REASON, cause: "membership" }, "pending")).toMatchObject({
    status: "closed",
    reason: null,
    action: "again",
  });
  expect(row({ status: "revoked", at: AT, reason: "Suspended." })).toMatchObject({ status: "revoked", action: "again" });
});

test("a license verified before the membership is approved grants nothing yet, and says so", () => {
  const verified = rxRow(license("TX", { status: "verified", at: AT, expiresOn: "2027-12-31" }), "pending", TODAY);
  expect(verified.status).toBe("verified");
  expect(verified.detail).toContain(
    "Texas license verified. You can order prescription products for delivery to Texas once your membership is approved.",
  );
});

test("a declined membership reserves On hold for held requests and shows verified or staff-declined licenses truthfully", () => {
  const requested = rxRow(license("TX", { status: "requested", at: AT }), "declined", TODAY);
  expect(requested).toMatchObject({ status: "on_hold", detail: "On hold while your membership is declined.", action: null, reason: null });
  const closedByMembership = rxRow(
    license("CO", { status: "declined", at: AT, reason: MEMBERSHIP_DECLINED_RX_REASON, cause: "membership" }),
    "declined",
    TODAY,
  );
  expect(closedByMembership).toMatchObject({ status: "on_hold", detail: "On hold while your membership is declined.", action: null });
  const verifiedState = rxRow(license("TX", { status: "verified", at: AT, expiresOn: "2027-12-31" }), "declined", TODAY);
  expect(verifiedState).toMatchObject({ status: "verified", action: null });
  const staffDeclined = rxRow(license("OK", { status: "declined", at: AT, reason: "Not found" }), "declined", TODAY);
  expect(staffDeclined).toMatchObject({ status: "declined", reason: "Not found", action: null });
});

test("the prescription step counts states and takes the tone of the one that most needs the shopper", () => {
  const row = (state: string, review: ShopperLicense["review"]) => rxRow(license(state, review), "approved", TODAY);
  const approved = row("TX", { status: "verified", at: AT, expiresOn: "2027-12-31" });
  const inReview = row("OK", { status: "requested", at: AT });
  const revoked = row("CO", { status: "revoked", at: AT, reason: "Suspended." });

  expect(rxSummary([approved], null)).toEqual({ tone: "done", label: "Approved" });
  expect(rxSummary([approved, inReview], "review_request")).toEqual({ tone: "current", label: "1 in review · 1 approved" });
  expect(rxSummary([inReview, revoked], "review_request")).toEqual({ tone: "danger", label: "1 revoked · 1 in review" });
  const expiring = row("NM", { status: "verified", at: AT, expiresOn: "2026-12-20" });
  expect(rxSummary([approved, expiring], null)).toEqual({ tone: "warning", label: "1 expires soon · 1 approved" });
  expect(rxSummary([], "add_license")).toEqual({ tone: "warning", label: "License needed" });
  expect(rxSummary([], null)).toEqual({ tone: "idle", label: "Not requested" });

  expect(rxRows([approved.license, inReview.license, revoked.license], "approved", TODAY).map((r) => r.status)).toEqual([
    "revoked",
    "in_review",
    "approved",
  ]);

  const held = [
    rxRow(license("TX", { status: "requested", at: AT }), "declined", TODAY),
    rxRow(license("CO", { status: "declined", at: AT, reason: MEMBERSHIP_DECLINED_RX_REASON, cause: "membership" }), "declined", TODAY),
  ];
  expect(rxSummary(held, null)).toEqual({ tone: "idle", label: "On hold" });
});

test("approved members hear about Rx results outside the membership page, most urgent first", () => {
  expect(rxNotices(NO_RX, TODAY)).toEqual([]);
  expect(
    rxNotices(
      {
        ...NO_RX,
        approved: [{ state: "TX", expiresOn: "2026-12-31" }],
        requested: ["OK"],
        closed: [{ state: "CO", status: "declined", at: AT }],
        todo: "review_request",
      },
      TODAY,
    ),
  ).toEqual([
    {
      tone: "warning",
      text: "Prescription access for Colorado was declined.",
      action: "See why and request again",
      href: "/account/practice#rx-CO",
    },
    {
      tone: "warning",
      text: "Your Texas approval expires Dec 31, 2026.",
      action: "Send your renewed license",
      href: "/account/practice#rx-TX",
    },
    { tone: "info", text: "We're verifying your Oklahoma license.", action: "Track it", href: "/account/practice#rx-OK" },
  ]);
  // A pending renewal replaces the expiring warning with a calm info notice, and membership closures never warn.
  expect(
    rxNotices(
      {
        ...NO_RX,
        approved: [{ state: "TX", expiresOn: "2026-12-31" }],
        renewing: ["TX"],
        closed: [{ state: "CO", status: "declined", at: AT, cause: "membership" }],
      },
      TODAY,
    ),
  ).toEqual([
    {
      tone: "info",
      text: "We're checking your renewed Texas license. Your approval continues until Dec 31, 2026.",
      action: "Track it",
      href: "/account/practice#rx-TX",
    },
  ]);
  expect(rxNotices({ ...NO_RX, expired: [{ state: "TX", expiresOn: "2026-11-30" }] }, TODAY)).toEqual([
    {
      tone: "warning",
      text: "Your Texas approval expired Nov 30, 2026.",
      action: "Send your renewed license",
      href: "/account/practice#rx-TX",
    },
  ]);
  expect(rxNotices({ ...NO_RX, approved: [{ state: "TX", expiresOn: "2027-12-31" }] }, TODAY)).toEqual([]);
  // Declined renewal surfaces on Account Overview even when the approval is far from expiry, and suppresses a duplicate expiring warning.
  expect(
    rxNotices(
      {
        ...NO_RX,
        approved: [{ state: "TX", expiresOn: "2026-12-20" }],
        renewalDeclined: ["TX"],
      },
      TODAY,
    ),
  ).toEqual([
    {
      tone: "warning",
      text: "We could not verify your renewed Texas license. Your current approval runs until Dec 20, 2026.",
      action: "See why and send again",
      href: "/account/practice#rx-TX",
    },
  ]);
  // Expired approval with a renewal already in review tells the shopper it is still in review instead of asking for a new one.
  expect(
    rxNotices(
      {
        ...NO_RX,
        expired: [{ state: "TX", expiresOn: "2026-11-30" }],
        renewing: ["TX"],
      },
      TODAY,
    ),
  ).toEqual([
    {
      tone: "warning",
      text: "Your Texas approval expired Nov 30, 2026. We're still reviewing your renewal.",
      action: "Track it",
      href: "/account/practice#rx-TX",
    },
  ]);
});

test("a notice that covers several states links to the whole prescription step", () => {
  const notices = rxNotices(
    {
      ...NO_RX,
      requested: ["OK", "NM"],
      closed: [
        { state: "CO", status: "revoked", at: AT },
        { state: "TX", status: "revoked", at: AT },
      ],
    },
    TODAY,
  );
  expect(notices.map(({ text, href }) => ({ text, href }))).toEqual([
    { text: "Prescription access for Colorado and Texas was revoked.", href: "/account/practice#prescription-access" },
    { text: "We're verifying your Oklahoma and New Mexico licenses.", href: "/account/practice#prescription-access" },
  ]);
});
