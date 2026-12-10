import { describe, expect, test } from "vitest";

import {
  addCalendarDays,
  checkoutTerms,
  checkTermsOrder,
  isPastDue,
  NET_30_DEFAULTS,
  paymentTermsFor,
  type ClientCreditTerms,
} from "./terms";

const activeTerms: ClientCreditTerms = {
  status: "active",
  kind: "net_30",
  netDays: NET_30_DEFAULTS.netDays,
  limitCents: NET_30_DEFAULTS.defaultLimitCents,
  updatedAt: 1,
  updatedBy: "user_staff",
};

describe("NET_30_DEFAULTS and calendar math", () => {
  test("ships with standard test defaults of Net 30 and $5,000 limit", () => {
    expect(NET_30_DEFAULTS.netDays).toBe(30);
    expect(NET_30_DEFAULTS.defaultLimitCents).toBe(500_000);
  });

  test("adds whole calendar days across year and leap-year boundaries", () => {
    expect(addCalendarDays("2026-12-05", 30)).toBe("2027-01-04");
    expect(addCalendarDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addCalendarDays("2028-02-28", 2)).toBe("2028-03-01");
  });

  test("treats an invoice as current on its due day and past due the next day", () => {
    const terms = paymentTermsFor(
      Date.parse("2026-12-05T18:00:00Z"),
      "2026-12-05",
      30,
    );
    expect(terms.dueDay).toBe("2027-01-04");
    expect(isPastDue(terms.dueDay, "2027-01-04")).toBe(false);
    expect(isPastDue(terms.dueDay, "2027-01-05")).toBe(true);
  });
});

describe("checkoutTerms", () => {
  test("returns null when client has no terms or revoked terms", () => {
    expect(
      checkoutTerms({
        membershipApproved: true,
        creditTerms: undefined,
        unpaidCents: 0,
        pastDueCount: 0,
      }),
    ).toBeNull();
    expect(
      checkoutTerms({
        membershipApproved: true,
        creditTerms: { ...activeTerms, status: "revoked" },
        unpaidCents: 0,
        pastDueCount: 0,
      }),
    ).toBeNull();
  });

  test("reports eligible, paused, past_due, and not_approved with live balances", () => {
    expect(
      checkoutTerms({
        membershipApproved: true,
        creditTerms: activeTerms,
        unpaidCents: 125_000,
        pastDueCount: 0,
      }),
    ).toEqual({
      status: "eligible",
      netDays: 30,
      limitCents: 500_000,
      usedCents: 125_000,
      availableCents: 375_000,
      pastDueCount: 0,
    });

    expect(
      checkoutTerms({
        membershipApproved: false,
        creditTerms: activeTerms,
        unpaidCents: 0,
        pastDueCount: 0,
      })?.status,
    ).toBe("not_approved");

    expect(
      checkoutTerms({
        membershipApproved: true,
        creditTerms: { ...activeTerms, status: "paused" },
        unpaidCents: 0,
        pastDueCount: 0,
      })?.status,
    ).toBe("paused");

    expect(
      checkoutTerms({
        membershipApproved: true,
        creditTerms: activeTerms,
        unpaidCents: 50_000,
        pastDueCount: 1,
      })?.status,
    ).toBe("past_due");
  });
});

describe("checkTermsOrder", () => {
  test("allows an order up to the exact remaining limit and refuses 1 cent over", () => {
    expect(
      checkTermsOrder({
        membershipApproved: true,
        creditTerms: activeTerms,
        unpaidCents: 300_000,
        pastDueCount: 0,
        orderTotalCents: 200_000,
      }),
    ).toEqual({
      ok: true,
      netDays: 30,
      limitCents: 500_000,
      usedCents: 300_000,
      availableCents: 200_000,
    });

    expect(
      checkTermsOrder({
        membershipApproved: true,
        creditTerms: activeTerms,
        unpaidCents: 300_000,
        pastDueCount: 0,
        orderTotalCents: 200_001,
      }),
    ).toMatchObject({ ok: false, code: "over_limit" });
  });

  test.each([
    ["no terms", { membershipApproved: true, creditTerms: undefined, unpaidCents: 0, pastDueCount: 0, orderTotalCents: 1000 }, "no_terms"],
    ["revoked terms", { membershipApproved: true, creditTerms: { ...activeTerms, status: "revoked" as const }, unpaidCents: 0, pastDueCount: 0, orderTotalCents: 1000 }, "no_terms"],
    ["unapproved membership", { membershipApproved: false, creditTerms: activeTerms, unpaidCents: 0, pastDueCount: 0, orderTotalCents: 1000 }, "not_approved"],
    ["paused terms", { membershipApproved: true, creditTerms: { ...activeTerms, status: "paused" as const }, unpaidCents: 0, pastDueCount: 0, orderTotalCents: 1000 }, "terms_paused"],
    ["past-due invoice", { membershipApproved: true, creditTerms: activeTerms, unpaidCents: 1000, pastDueCount: 1, orderTotalCents: 1000 }, "past_due"],
    ["zero total", { membershipApproved: true, creditTerms: activeTerms, unpaidCents: 0, pastDueCount: 0, orderTotalCents: 0 }, "invalid_total"],
  ] as const)("refuses %s with %s", (_, input, code) => {
    expect(checkTermsOrder(input)).toMatchObject({ ok: false, code });
  });
});
