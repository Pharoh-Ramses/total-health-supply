import { ConvexError } from "convex/values";
import { describe, expect, test } from "vitest";

import {
  addDays,
  businessDay,
  closeLicense,
  parseDocument,
  requestLicense,
  rxAccess,
  rxHistoryOf,
  rxStanding,
  verifyLicense,
  type License,
} from "./licenses";

const TODAY = "2026-12-03";
const YESTERDAY = "2026-12-02";

const requested = (state = "TX"): License => ({ state, number: "D-1", practitioner: "Dr. Ada", review: { status: "requested", at: 1, by: "ada@bright.example" } });
const verified = (state = "TX", expiresOn = "2027-06-30"): License => ({
  state,
  number: "D-1",
  review: { status: "verified", at: 2, by: "user_staff", expiresOn },
});
const declined = (state = "TX"): License => ({ state, number: "D-1", review: { status: "declined", at: 3, by: "user_staff", reason: "Not found on the board" } });
const revoked = (state = "TX"): License => ({ state, number: "D-1", review: { status: "revoked", at: 4, by: "user_staff", reason: "Suspended" } });

describe("rxAccess", () => {
  test.each([
    ["no license", [], "TX", { kind: "denied", reason: "no_license" }],
    ["requested", [requested()], "TX", { kind: "denied", reason: "not_approved" }],
    ["declined", [declined()], "TX", { kind: "denied", reason: "not_approved" }],
    ["revoked", [revoked()], "TX", { kind: "denied", reason: "not_approved" }],
    ["expired yesterday", [verified("TX", YESTERDAY)], "TX", { kind: "denied", reason: "expired" }],
    ["TX license, ship-to OK", [verified("TX")], "OK", { kind: "denied", reason: "other_state" }],
    ["null ship-to, nothing current", [requested(), verified("OK", YESTERDAY)], null, { kind: "denied", reason: "expired" }],
  ] as const)("%s", (_name, licenses, shipTo, expected) => {
    expect(rxAccess(licenses, shipTo, TODAY)).toEqual(expected);
  });

  test("a TX license valid today approves ship-to TX, and a null ship-to approves on any current license", () => {
    expect(rxAccess([verified("TX", TODAY)], "TX", TODAY)).toMatchObject({ kind: "approved", license: { state: "TX" } });
    expect(rxAccess([requested("TX"), verified("OK")], null, TODAY)).toMatchObject({ kind: "approved", license: { state: "OK" } });
  });
});

describe("rxStanding", () => {
  const history = { orderCount: 12, lastOrderAt: 5 };
  test.each([
    ["nothing at all", [], undefined, { approved: [], requested: [], todo: null, history: null }],
    ["a request waits", [requested()], history, { approved: [], requested: ["TX"], todo: "review_request", history }],
    ["Rx history, no license", [], history, { approved: [], requested: [], todo: "add_license", history }],
    ["Rx history, expired license", [verified("TX", YESTERDAY)], history, { approved: [], requested: [], todo: "add_license", history }],
    ["Rx history, staff declined", [declined()], history, { approved: [], requested: [], todo: null, history }],
    ["Rx history, staff revoked", [revoked()], history, { approved: [], requested: [], todo: null, history }],
    [
      "approved in two states, soonest expiry first",
      [verified("TX", "2027-06-30"), verified("OK", "2027-01-03")],
      history,
      { approved: [{ state: "OK", expiresOn: "2027-01-03" }, { state: "TX", expiresOn: "2027-06-30" }], requested: [], todo: null, history },
    ],
  ] as const)("%s", (_name, licenses, rx, expected) => {
    expect(rxStanding(licenses, rx, TODAY)).toEqual(expected);
  });
});

function refusal(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ConvexError);
    return (error as ConvexError<{ code: string }>).data.code;
  }
  throw new Error("expected a refusal");
}

describe("license transitions", () => {
  const staff = { at: 10, by: "user_staff" };
  const input = { state: "tx", number: " D-1 ", practitioner: "Dr. Ada" };

  test("a request replaces a declined entry, keeps one entry per state, and repeating it changes nothing", () => {
    const first = requestLicense([declined(), verified("OK")], input, { at: 5, by: "ada@bright.example" }, TODAY)!;
    expect(first.licenses.map((row) => [row.state, row.review.status])).toEqual([["OK", "verified"], ["TX", "requested"]]);
    expect(first.license.history?.map((row) => row.status)).toEqual(["declined"]);
    expect(requestLicense(first.licenses, input, { at: 6, by: "ada@bright.example" }, TODAY)).toBeNull();
    expect(refusal(() => requestLicense([verified("TX")], input, { at: 6, by: "ada@bright.example" }, TODAY))).toBe("already_approved");
    expect(requestLicense([verified("TX", YESTERDAY)], input, { at: 6, by: "ada@bright.example" }, TODAY)?.license.review.status).toBe("requested");
  });

  test("verifying keeps the applicant's document and practitioner, records the request in history, and refuses a past expiry", () => {
    const document = { key: "license-documents/user_ada/0f8fad5b-d9cb-469f-a165-70867728950e", name: "tx.pdf", contentType: "application/pdf", size: 1000 };
    const asked = { ...requested(), document };
    const done = verifyLicense([asked], { state: "TX", number: "D-1", expiresOn: "2027-06-30" }, staff, TODAY)!;
    expect(done.license).toMatchObject({ practitioner: "Dr. Ada", document, review: { status: "verified", expiresOn: "2027-06-30" } });
    expect(done.license.history?.map((row) => row.status)).toEqual(["requested"]);
    expect(verifyLicense(done.licenses, { state: "TX", number: "D-1", expiresOn: "2027-06-30" }, staff, TODAY)).toBeNull();
    expect(refusal(() => verifyLicense([], { state: "TX", number: "D-1", expiresOn: YESTERDAY }, staff, TODAY))).toBe("expired");
    expect(refusal(() => verifyLicense([], { state: "TX", number: "D-1", expiresOn: "2027-02-30" }, staff, TODAY))).toBe("invalid_expiry");
  });

  test("decline answers only a request, revoke ends only a verified license, and a repeat changes nothing", () => {
    expect(refusal(() => closeLicense([verified()], { status: "declined", state: "TX", reason: "No" }, staff))).toBe("not_requested");
    expect(refusal(() => closeLicense([requested()], { status: "revoked", state: "TX", reason: "No" }, staff))).toBe("not_verified");
    expect(refusal(() => closeLicense([requested()], { status: "declined", state: "TX", reason: "  " }, staff))).toBe("reason_required");
    const gone = closeLicense([verified()], { status: "revoked", state: "TX", reason: "Suspended" }, staff)!;
    expect(rxAccess(gone.licenses, "TX", TODAY)).toEqual({ kind: "denied", reason: "not_approved" });
    expect(closeLicense(gone.licenses, { status: "revoked", state: "TX", reason: "Suspended" }, staff)).toBeNull();
  });

  test("a recorded document must sit under the caller's own prefix", () => {
    const document = { key: "license-documents/user_ada/0f8fad5b-d9cb-469f-a165-70867728950e", name: "tx.pdf", contentType: "application/pdf", size: 1000 };
    expect(parseDocument(document, { kind: "shopper", clerkUserId: "user_ada" })).toEqual(document);
    expect(refusal(() => parseDocument(document, { kind: "shopper", clerkUserId: "user_bob" }))).toBe("invalid_document");
    expect(refusal(() => parseDocument(document, { kind: "staff" }))).toBe("invalid_document");
    expect(refusal(() => parseDocument({ ...document, size: 11 * 1024 * 1024 }, { kind: "shopper", clerkUserId: "user_ada" }))).toBe("invalid_document");
    expect(refusal(() => parseDocument({ ...document, contentType: "text/html" }, { kind: "shopper", clerkUserId: "user_ada" }))).toBe("invalid_document");
  });
});

test("Rx history counts orders with an Rx line, and is absent without one", () => {
  const lines = [
    { orderId: "a", orderedAt: 1, skuId: "rx" },
    { orderId: "a", orderedAt: 1, skuId: "otc" },
    { orderId: "b", orderedAt: 9, skuId: "rx" },
    { orderId: "c", orderedAt: 12, skuId: "otc" },
  ];
  expect(rxHistoryOf(lines, (sku) => sku === "rx")).toEqual({ orderCount: 2, lastOrderAt: 9 });
  expect(rxHistoryOf(lines, () => false)).toBeUndefined();
});

test("the business day follows Pacific time, and days add across month ends", () => {
  expect(businessDay(Date.UTC(2026, 11, 3, 7, 59))).toBe("2026-12-02");
  expect(businessDay(Date.UTC(2026, 11, 3, 8, 0))).toBe("2026-12-03");
  expect(addDays("2026-12-20", 30)).toBe("2027-01-19");
});
