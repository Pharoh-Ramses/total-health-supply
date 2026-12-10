import { ConvexError } from "convex/values";
import { describe, expect, test } from "vitest";

import {
  addDays,
  applicationTypeOf,
  businessDay,
  clearHeldRenewals,
  closeLicense,
  closeRequests,
  declineRenewal,
  hasCurrentRxApproval,
  isHeldRenewal,
  licenseDispositions,
  licensesOf,
  MEMBERSHIP_REVOKED_RX_REASON,
  mergeLicenses,
  parseDocument,
  renewLicense,
  reopenHeld,
  requestLicense,
  revisionOf,
  rxAccess,
  rxHistoryOf,
  rxStanding,
  RX_WORKLISTS,
  shopperLicense,
  verifyLicense,
  verifyRenewal,
  type License,
  type RxWorklist,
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
  const none = { approved: [], requested: [], renewing: [], renewalDeclined: [], expired: [], closed: [], todo: null, history: null };
  test.each([
    ["nothing at all", [], undefined, none],
    ["a request waits", [requested()], history, { ...none, requested: ["TX"], todo: "review_request", history }],
    ["Rx history, no license", [], history, { ...none, todo: "add_license", history }],
    [
      "Rx history, expired license",
      [verified("TX", YESTERDAY)],
      history,
      { ...none, expired: [{ state: "TX", expiresOn: YESTERDAY }], todo: "add_license", history },
    ],
    ["Rx history, staff declined", [declined()], history, { ...none, closed: [{ state: "TX", status: "declined", at: 3 }], history }],
    ["Rx history, staff revoked", [revoked()], history, { ...none, closed: [{ state: "TX", status: "revoked", at: 4 }], history }],
    [
      "approved in two states, soonest expiry first",
      [verified("TX", "2027-06-30"), verified("OK", "2027-01-03")],
      history,
      { ...none, approved: [{ state: "OK", expiresOn: "2027-01-03" }, { state: "TX", expiresOn: "2027-06-30" }], history },
    ],
    [
      "expired and closed states, most recent first, beside a current approval",
      [verified("CA", "2026-01-31"), verified("TX", YESTERDAY), declined("CO"), revoked("OK"), verified("NM")],
      undefined,
      {
        ...none,
        approved: [{ state: "NM", expiresOn: "2027-06-30" }],
        expired: [
          { state: "TX", expiresOn: YESTERDAY },
          { state: "CA", expiresOn: "2026-01-31" },
        ],
        closed: [
          { state: "OK", status: "revoked", at: 4 },
          { state: "CO", status: "declined", at: 3 },
        ],
      },
    ],
  ] as const)("%s", (_name, licenses, rx, expected) => {
    expect(rxStanding(licenses, rx, TODAY)).toEqual(expected);
  });
});

describe("RX_WORKLISTS", () => {
  const history = { orderCount: 12, lastOrderAt: 5 };
  const lists = (licenses: License[], rx?: typeof history, membership?: "approved" | "pending" | "declined" | null) =>
    (Object.keys(RX_WORKLISTS) as RxWorklist[]).filter((list) => RX_WORKLISTS[list](rxStanding(licenses, rx, TODAY), TODAY, membership));
  test.each([
    ["no license and no Rx orders", [], undefined, "approved", []],
    ["a waiting request", [requested()], undefined, "pending", ["requested"]],
    ["Rx orders and no license", [], history, "approved", ["license_needed"]],
    ["approved until next year", [verified("TX", "2027-06-30")], undefined, "approved", []],
    ["approved for 30 more days", [verified("TX", "2027-01-02")], undefined, "approved", ["expiring"]],
    ["pending member with license expiring in 30 days", [verified("TX", "2027-01-02")], undefined, "pending", []],
    ["declined member with license expiring in 30 days", [verified("TX", "2027-01-02")], undefined, "declined", []],
    ["approved for 31 more days", [verified("TX", "2027-01-03")], undefined, "approved", []],
    ["expired with nothing else current", [verified("TX", YESTERDAY)], undefined, "approved", ["expired"]],
    ["expired in TX, current in OK", [verified("TX", YESTERDAY), verified("OK")], undefined, "approved", ["expired"]],
    ["expired, and a request for another state waits", [verified("TX", YESTERDAY), requested("OK")], undefined, "approved", ["requested", "expired"]],
    ["staff revoked it", [revoked()], history, "approved", []],
  ] as const)("%s", (_name, licenses, rx, membership, expected) => {
    expect(lists([...licenses], rx, membership)).toEqual(expected);
  });

  test("hasCurrentRxApproval requires an approved membership and a current license", () => {
    const standing = rxStanding([verified("TX")], undefined, TODAY);
    expect(hasCurrentRxApproval(standing, "approved")).toBe(true);
    expect(hasCurrentRxApproval(standing, "pending")).toBe(false);
    expect(hasCurrentRxApproval(standing, "declined")).toBe(false);
    expect(hasCurrentRxApproval(standing, null)).toBe(false);
    expect(hasCurrentRxApproval(rxStanding([], undefined, TODAY), "approved")).toBe(false);
  });

  test("applicationTypeOf follows the current application, not earlier closed licenses", () => {
    const oldDeclined: License = { ...declined("TX"), review: { status: "declined", at: 10, by: "user_staff", reason: "Closed" } };
    const newDeclined: License = { ...declined("TX"), review: { status: "declined", at: 20, by: "user_staff", reason: "Closed" } };
    expect(applicationTypeOf([], 20, TODAY)).toBe("general");
    expect(applicationTypeOf([oldDeclined], 20, TODAY)).toBe("general");
    expect(applicationTypeOf([newDeclined], 20, TODAY)).toBe("rx");
    expect(applicationTypeOf([requested("TX")], 20, TODAY)).toBe("rx");
    expect(applicationTypeOf([{ ...verified("TX"), review: { status: "verified", at: 5, by: "user_staff", expiresOn: "2027-06-30" } }], 20, TODAY)).toBe("rx");
    expect(applicationTypeOf([{ ...verified("TX", YESTERDAY), review: { status: "verified", at: 5, by: "user_staff", expiresOn: YESTERDAY } }], 20, TODAY)).toBe("general");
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
    expect(first.license.history?.map((row) => row.review.status)).toEqual(["declined"]);
    expect(requestLicense(first.licenses, input, { at: 6, by: "ada@bright.example" }, TODAY)).toBeNull();
    expect(refusal(() => requestLicense([verified("TX")], input, { at: 6, by: "ada@bright.example" }, TODAY))).toBe("already_approved");
    expect(requestLicense([verified("TX", YESTERDAY)], input, { at: 6, by: "ada@bright.example" }, TODAY)?.license.review.status).toBe("requested");
  });

  test("verifying keeps the applicant's document and practitioner, records the request in history, and refuses a past expiry", () => {
    const document = { key: "license-documents/user_ada/0f8fad5b-d9cb-469f-a165-70867728950e", name: "tx.pdf", contentType: "application/pdf", size: 1000 };
    const asked = { ...requested(), document };
    const done = verifyLicense([asked], { state: "TX", number: "D-1", expiresOn: "2027-06-30", reviewedAt: 1 }, staff, TODAY)!;
    expect(done.license).toMatchObject({ practitioner: "Dr. Ada", document, review: { status: "verified", expiresOn: "2027-06-30" } });
    expect(done.license.history?.map((row) => row.review.status)).toEqual(["requested"]);
    // A retry with the stamp of the request it already answered converges.
    expect(verifyLicense(done.licenses, { state: "TX", number: "D-1", expiresOn: "2027-06-30", reviewedAt: 1 }, staff, TODAY)).toBeNull();
    expect(refusal(() => verifyLicense([], { state: "TX", number: "D-1", expiresOn: YESTERDAY, reviewedAt: null }, staff, TODAY))).toBe("expired");
    expect(refusal(() => verifyLicense([], { state: "TX", number: "D-1", expiresOn: "2027-02-30", reviewedAt: null }, staff, TODAY))).toBe(
      "invalid_expiry",
    );
  });

  test("decline answers only a request, revoke ends only a verified license, and a repeat changes nothing", () => {
    expect(refusal(() => closeLicense([verified()], { status: "declined", state: "TX", reason: "No", reviewedAt: 2 }, staff))).toBe("not_requested");
    expect(refusal(() => closeLicense([requested()], { status: "revoked", state: "TX", reason: "No", reviewedAt: 1 }, staff))).toBe("not_verified");
    expect(refusal(() => closeLicense([requested()], { status: "declined", state: "TX", reason: "  ", reviewedAt: 1 }, staff))).toBe(
      "reason_required",
    );
    const gone = closeLicense([verified()], { status: "revoked", state: "TX", reason: "Suspended", reviewedAt: 2 }, staff)!;
    expect(rxAccess(gone.licenses, "TX", TODAY)).toEqual({ kind: "denied", reason: "not_approved" });
    expect(closeLicense(gone.licenses, { status: "revoked", state: "TX", reason: "Suspended", reviewedAt: 2 }, staff)).toBeNull();
  });

  test("a staff decision applies only to the revision staff reviewed", () => {
    const replaced: License = { ...requested(), number: "D-2", review: { status: "requested", at: 7, by: "ada@bright.example" } };
    const verify = { state: "TX", number: "D-2", expiresOn: "2027-06-30" };
    expect(refusal(() => verifyLicense([replaced], { ...verify, reviewedAt: 1 }, staff, TODAY))).toBe("license_changed");
    expect(refusal(() => verifyLicense([replaced], { ...verify, reviewedAt: null }, staff, TODAY))).toBe("license_changed");
    expect(refusal(() => verifyLicense([], { ...verify, reviewedAt: 7 }, staff, TODAY))).toBe("license_changed");
    expect(verifyLicense([replaced], { ...verify, reviewedAt: 7 }, staff, TODAY)?.license.review.status).toBe("verified");
    expect(refusal(() => closeLicense([replaced], { status: "declined", state: "TX", reason: "No", reviewedAt: 1 }, staff))).toBe(
      "license_changed",
    );
    expect(refusal(() => closeLicense([verified()], { status: "revoked", state: "TX", reason: "No", reviewedAt: 1 }, staff))).toBe(
      "license_changed",
    );
  });

  test("history keeps the whole superseded record: number, practitioner, document, and review", () => {
    const document = { key: "license-documents/user_ada/0f8fad5b-d9cb-469f-a165-70867728950e", name: "tx.pdf", contentType: "application/pdf", size: 1000 };
    const held: License = { state: "TX", number: "D-1", practitioner: "Dr. Ada", document, review: verified().review };
    const next = requestLicense([{ ...held, review: { ...held.review, expiresOn: YESTERDAY } }], { state: "TX", number: "D-2", practitioner: "Dr. Bea" }, { at: 9, by: "ada@bright.example" }, TODAY)!;
    expect(next.license).toMatchObject({ number: "D-2", practitioner: "Dr. Bea" });
    expect(next.license.document).toBeUndefined();
    expect(next.license.history).toEqual([{ number: "D-1", practitioner: "Dr. Ada", document, review: { ...held.review, expiresOn: YESTERDAY } }]);
  });

  test("history entries stored before records read as records with only their review", () => {
    const old = { state: "TX", number: "D-2", review: verified().review, history: [declined().review, { number: "D-1", review: requested().review }] };
    expect(licensesOf({ licenses: [old] })).toEqual([{ ...old, history: [{ review: declined().review }, { number: "D-1", review: requested().review }] }]);
    expect(licensesOf({})).toEqual([]);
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

describe("renewal", () => {
  const document = { key: "license-documents/user_ada/0f8fad5b-d9cb-469f-a165-70867728950e", name: "tx-2028.pdf", contentType: "application/pdf", size: 1000 };
  const approval: License = { ...verified("TX", "2027-01-02"), practitioner: "Dr. Ada" };
  const sent = { at: 20, by: "ada@bright.example" };
  const staff = { at: 30, by: "user_staff" };
  const renew = (licenses: License[], number = "D-1") =>
    renewLicense(licenses, { state: "TX", number, practitioner: "Dr. Ada", document }, sent, TODAY)!;

  test("only a current approval takes a renewal, and the approval stays in force while it waits", () => {
    for (const held of [[], [requested()], [verified("TX", YESTERDAY)], [revoked()]]) {
      expect(refusal(() => renew(held))).toBe("not_current");
    }
    const { licenses } = renew([approval, verified("OK")]);
    expect(rxAccess(licenses, "TX", TODAY)).toMatchObject({ kind: "approved", license: { number: "D-1" } });
    expect(rxStanding(licenses, undefined, TODAY)).toMatchObject({ renewing: ["TX"], todo: "review_request" });
    expect((Object.keys(RX_WORKLISTS) as RxWorklist[]).filter((list) => RX_WORKLISTS[list](rxStanding(licenses, undefined, TODAY), TODAY))).toEqual([
      "requested",
      "expiring",
    ]);
    expect(renewLicense(licenses, { state: "TX", number: "D-1", practitioner: "Dr. Ada", document }, { at: 21, by: sent.by }, TODAY)).toBeNull();
  });

  test("a renewal moves the revision, so a decision staff opened before it is refused", () => {
    const { licenses, license } = renew([approval]);
    expect(revisionOf(license)).toBe(20);
    expect(refusal(() => closeLicense(licenses, { status: "revoked", state: "TX", reason: "No", reviewedAt: 2 }, staff))).toBe("license_changed");
    expect(refusal(() => verifyRenewal(licenses, { state: "TX", expiresOn: "2028-06-30", reviewedAt: 2 }, staff, TODAY))).toBe("license_changed");
  });

  test("verifying a renewal makes its credential the license, keeps the approval it replaced in history, and converges", () => {
    const { licenses } = renew([approval], "D-9");
    const done = verifyRenewal(licenses, { state: "TX", expiresOn: "2028-06-30", reviewedAt: 20 }, staff, TODAY)!;
    expect(done.license).toEqual({
      state: "TX",
      number: "D-9",
      practitioner: "Dr. Ada",
      document,
      review: { status: "verified", at: 30, by: "user_staff", expiresOn: "2028-06-30" },
      history: [{ number: "D-1", practitioner: "Dr. Ada", review: approval.review }],
    });
    expect(rxStanding(done.licenses, undefined, TODAY)).toMatchObject({ renewing: [], todo: null, approved: [{ state: "TX", expiresOn: "2028-06-30" }] });
    expect(verifyRenewal(done.licenses, { state: "TX", expiresOn: "2028-06-30", reviewedAt: 20 }, staff, TODAY)).toBeNull();
    expect(refusal(() => verifyRenewal(done.licenses, { state: "TX", expiresOn: "2029-06-30", reviewedAt: 30 }, staff, TODAY))).toBe("no_renewal");
    expect(refusal(() => verifyRenewal(licenses, { state: "TX", expiresOn: YESTERDAY, reviewedAt: 20 }, staff, TODAY))).toBe("expired");
  });

  test("declining a renewal leaves the approval in force, and sending again keeps the declined one in history", () => {
    const { licenses } = renew([approval]);
    const declinedOnce = declineRenewal(licenses, { state: "TX", reason: "Photo unreadable", reviewedAt: 20 }, staff)!;
    expect(declinedOnce.license.renewal).toMatchObject({ number: "D-1", declined: { at: 30, by: "user_staff", reason: "Photo unreadable" } });
    expect(revisionOf(declinedOnce.license)).toBe(30);
    expect(rxAccess(declinedOnce.licenses, "TX", TODAY)).toMatchObject({ kind: "approved" });
    expect(rxStanding(declinedOnce.licenses, undefined, TODAY)).toMatchObject({ renewing: [], renewalDeclined: ["TX"], todo: null });
    expect(declineRenewal(declinedOnce.licenses, { state: "TX", reason: "Photo unreadable", reviewedAt: 20 }, staff)).toBeNull();
    expect(shopperLicense(declinedOnce.license).renewal).toEqual({
      number: "D-1",
      practitioner: "Dr. Ada",
      document: { name: "tx-2028.pdf" },
      at: 20,
      declined: { at: 30, reason: "Photo unreadable" },
    });

    const again = renewLicense(declinedOnce.licenses, { state: "TX", number: "D-1", practitioner: "Dr. Ada" }, { at: 40, by: sent.by }, TODAY)!;
    expect(again.license.renewal).toEqual({ number: "D-1", practitioner: "Dr. Ada", at: 40, by: sent.by });
    expect(again.license.history).toEqual([
      { number: "D-1", practitioner: "Dr. Ada", document, review: { status: "declined", at: 30, by: "user_staff", reason: "Photo unreadable" } },
    ]);
  });

  test("updating an unanswered renewal preserves its document until replaced, removed, or renumbered, and stays editable after expiry", () => {
    const { licenses } = renew([approval]);
    const edited = renewLicense(
      licenses,
      { state: "TX", number: "D-1", practitioner: "Dr. Ada Lovelace" },
      { at: 22, by: sent.by },
      TODAY,
    )!;
    expect(edited.license.renewal?.document).toEqual(document);
    // Still editable and protected even after the old approval has passed its expiry.
    const afterExpiryDay = "2027-01-05";
    expect(
      refusal(() =>
        requestLicense(
          edited.licenses,
          { state: "TX", number: "D-9", practitioner: "Dr. Ada" },
          { at: 23, by: sent.by },
          afterExpiryDay,
        ),
      ),
    ).toBe("renewal_pending");
    const updatedAfterExpiry = renewLicense(
      edited.licenses,
      { state: "TX", number: "D-1", practitioner: "Dr. Ada L." },
      { at: 24, by: sent.by },
      afterExpiryDay,
    )!;
    expect(updatedAfterExpiry.license.renewal?.document).toEqual(document);
    // Explicitly removing drops the carried document; changing the number drops it too.
    const removed = renewLicense(
      updatedAfterExpiry.licenses,
      { state: "TX", number: "D-1", practitioner: "Dr. Ada L.", removeDocument: true },
      { at: 25, by: sent.by },
      afterExpiryDay,
    )!;
    expect(removed.license.renewal?.document).toBeUndefined();
    const renumbered = renewLicense(
      edited.licenses,
      { state: "TX", number: "D-2", practitioner: "Dr. Ada" },
      { at: 26, by: sent.by },
      TODAY,
    )!;
    expect(renumbered.license.renewal?.document).toBeUndefined();
  });

  test("membership closure marks a pending renewal with cause 'membership' and reopens or clears cleanly", () => {
    const { licenses } = renew([approval]);
    const closed = closeRequests(licenses, staff, MEMBERSHIP_REVOKED_RX_REASON)!;
    expect(closed.states).toEqual(["TX"]);
    expect(closed.licenses[0].renewal?.declined).toMatchObject({ cause: "membership", reason: MEMBERSHIP_REVOKED_RX_REASON });
    expect(isHeldRenewal(closed.licenses[0])).toBe(true);
    expect(rxStanding(closed.licenses, undefined, TODAY).renewalDeclined).toEqual([]);
    expect(shopperLicense(closed.licenses[0]).renewal?.declined).toMatchObject({ cause: "membership" });

    const reopened = reopenHeld(closed.licenses, ["TX"], 40, () => sent.by)!;
    expect(reopened.states).toEqual(["TX"]);
    expect(reopened.licenses[0].renewal?.declined).toBeUndefined();
    expect(reopened.licenses[0].renewal?.document).toEqual(document);
    expect(reopened.licenses[0].history).toContainEqual(
      expect.objectContaining({ review: expect.objectContaining({ status: "declined", cause: "membership" }) }),
    );

    const cleared = clearHeldRenewals(closed.licenses)!;
    expect(cleared[0].renewal).toBeUndefined();
    expect(cleared[0].history).toContainEqual(
      expect.objectContaining({ review: expect.objectContaining({ status: "declined", cause: "membership" }) }),
    );
  });

  test("revoking a verified license archives a waiting renewal and its document into history", () => {
    const { licenses } = renew([approval], "D-99");
    const gone = closeLicense(licenses, { status: "revoked", state: "TX", reason: "Board suspended it", reviewedAt: 20 }, staff)!;
    expect(gone.license.renewal).toBeUndefined();
    expect(rxStanding(gone.licenses, undefined, TODAY).renewing).toEqual([]);
    expect(gone.license.history).toContainEqual({
      number: "D-99",
      practitioner: "Dr. Ada",
      document,
      review: { status: "declined", at: 30, by: "user_staff", reason: "Board suspended it" },
    });
  });

  test("licensesOf normalizes legacy membership-closed renewals written without cause", () => {
    const legacy = licensesOf({
      licenses: [
        {
          ...approval,
          renewal: {
            number: "D-2",
            practitioner: "Dr. Ada",
            document,
            at: 20,
            by: sent.by,
            declined: {
              at: 30,
              by: "user_staff",
              reason: "Your membership was revoked. Contact customer care to ask for prescription access again.",
            },
          },
        },
      ],
    });
    expect(legacy[0].renewal?.declined?.cause).toBe("membership");
    expect(isHeldRenewal(legacy[0])).toBe(true);
    expect(rxStanding(legacy, undefined, TODAY).renewalDeclined).toEqual([]);
    const reopened = reopenHeld(legacy, ["TX"], 40, () => sent.by)!;
    expect(reopened.licenses[0].renewal?.declined).toBeUndefined();
    expect(reopened.licenses[0].renewal?.document).toEqual(document);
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

describe("linking a duplicate", () => {
  const at = (license: License, time: number): License => ({ ...license, review: { ...license.review, at: time } });
  const records = (licenses: ReadonlyArray<License>) => licenses.flatMap((license) => [...(license.history ?? []), license]).length;
  const choose = (keep: "pending" | "target", pending: License, target: License) => ({
    state: pending.state,
    keep,
    pendingRevision: revisionOf(pending),
    targetRevision: revisionOf(target),
  });

  test.each([
    ["a current target approval", at(requested("TX"), 9), verified("TX"), "target"],
    ["an expired target license", at(requested("TX"), 9), verified("TX", YESTERDAY), "pending"],
    ["a revoked target license", at(verified("TX"), 9), revoked("TX"), "pending"],
  ] as const)("a state both hold is a conflict, and the suggestion keeps %s's side", (_name, pending, target, suggested) => {
    expect(licenseDispositions([pending], [target], TODAY)).toEqual([{ state: "TX", kind: "conflict", pending, target, suggested }]);
  });

  test("a state only the pending client holds moves whole, and states only the target holds stay", () => {
    const moving = { ...at(declined("CA"), 9), number: "C-1" };
    expect(licenseDispositions([moving], [verified("OK")], TODAY)).toEqual([{ state: "CA", kind: "moves", moving }]);
    expect(mergeLicenses([moving], [verified("OK")], [])).toEqual([moving, verified("OK")]);
  });

  test.each(["pending", "target"] as const)("keeping the %s license puts the other into its history as whole records", (keep) => {
    const pending: License = { ...at(requested("TX"), 9), number: "P-1", practitioner: "Dr. Pat" };
    const target: License = { ...verified("TX"), number: "T-1", practitioner: "Dr. Tia", history: [{ number: "T-0", review: at(declined(), 1).review }] };
    const [kept] = mergeLicenses([pending], [target], [choose(keep, pending, target)]);
    const [winner, other] = keep === "pending" ? [pending, target] : [target, pending];
    expect(kept.number).toBe(winner.number);
    expect(kept.review).toEqual(winner.review);
    expect(kept.history).toContainEqual({ number: other.number, practitioner: other.practitioner, review: other.review });
    expect(records([kept])).toBe(records([pending]) + records([target]));
  });

  test.each([
    ["no choice for a conflict", []],
    ["a stale pending revision", [{ state: "TX", keep: "pending", pendingRevision: 1, targetRevision: 2 }]],
    ["a stale target revision", [{ state: "TX", keep: "target", pendingRevision: 9, targetRevision: 1 }]],
    ["a choice for a state that is not a conflict", [{ state: "TX", keep: "pending", pendingRevision: 9, targetRevision: 2 }, { state: "CA", keep: "pending", pendingRevision: 9, targetRevision: 2 }]],
  ] as const)("refuses %s", (_name, choices) => {
    expect(refusal(() => mergeLicenses([at(requested("TX"), 9), at(verified("CA"), 9)], [verified("TX")], choices))).toBe("license_changed");
  });

  test("refuses linking when the unselected side has a pending renewal, and prefers keeping the renewing side", () => {
    const pending: License = { ...at(requested("TX"), 9), number: "P-1", practitioner: "Dr. Pat" };
    const target: License = {
      ...verified("TX"),
      number: "T-1",
      practitioner: "Dr. Tia",
      renewal: { number: "T-2", practitioner: "Dr. Tia", at: 20, by: "tia@clinic.example" },
    };
    expect(licenseDispositions([pending], [target], TODAY)).toEqual([
      { state: "TX", kind: "conflict", pending, target, suggested: "target" },
    ]);
    expect(refusal(() => mergeLicenses([pending], [target], [choose("pending", pending, target)]))).toBe("renewal_waiting");
    // Keeping the side with the pending renewal succeeds and retains the renewal intact.
    const [kept] = mergeLicenses([pending], [target], [choose("target", pending, target)]);
    expect(kept.renewal).toEqual(target.renewal);
    expect(kept.history).toContainEqual({ number: "P-1", practitioner: "Dr. Pat", review: pending.review });
  });
});

