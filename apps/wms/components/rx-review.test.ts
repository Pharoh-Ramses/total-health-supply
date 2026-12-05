import { describe, expect, it } from "vitest";

import type { StaffLicense } from "@ths/backend/licenses";

import {
  actionsFor,
  approvedText,
  declineRenewalDone,
  declineRenewalEffect,
} from "./rx-review";

const TODAY = "2026-12-03";

describe("approvedText", () => {
  it("uses clear pending-membership copy when verifying a license on a pending application", () => {
    expect(
      approvedText({
        clientName: "Acme Clinic",
        state: "TX",
        expiresOn: "2027-12-31",
        membershipStatus: "pending",
      }),
    ).toBe(
      "Verified the TX license through Dec 31, 2027. Rx starts once you approve Acme Clinic's membership.",
    );
  });
});

describe("declineRenewalEffect and declineRenewalDone", () => {
  it("branches copy truthfully when the prior approval has already expired", () => {
    expect(declineRenewalEffect("TX", "2026-11-20", TODAY)).toBe(
      "Their TX approval expired Nov 20. Declining emails the practice so they can send a new license.",
    );
    expect(
      declineRenewalDone({
        clientName: "Acme Clinic",
        state: "TX",
        currentExpiresOn: "2026-11-20",
        today: TODAY,
      }),
    ).toBe(
      "Declined Acme Clinic's TX renewal. Their prior approval expired Nov 20. They were emailed the reason.",
    );
  });

  it("branches copy truthfully when membership is pending", () => {
    expect(declineRenewalEffect("TX", "2027-06-30", TODAY, "pending")).toBe(
      "Emails the practice the reason. Their TX license stays verified until Jun 30, 2027; Rx starts once you approve the membership.",
    );
    expect(
      declineRenewalDone({
        clientName: "Acme Clinic",
        state: "TX",
        currentExpiresOn: "2027-06-30",
        membershipStatus: "pending",
        today: TODAY,
      }),
    ).toBe(
      "Declined Acme Clinic's TX renewal. Their TX license stays verified until Jun 30, 2027 while membership is pending. They were emailed the reason.",
    );
  });

  it("keeps current-approval continuity copy while the prior approval is still current", () => {
    expect(declineRenewalEffect("TX", "2027-06-30", TODAY)).toBe(
      "Emails the practice the reason. Their current TX approval continues until Jun 30, 2027.",
    );
    expect(
      declineRenewalDone({
        clientName: "Acme Clinic",
        state: "TX",
        currentExpiresOn: "2027-06-30",
        today: TODAY,
      }),
    ).toBe(
      "Declined Acme Clinic's TX renewal. Their current approval continues until Jun 30, 2027. They were emailed the reason.",
    );
  });
});

describe("actionsFor", () => {
  const base: StaffLicense = {
    state: "TX",
    number: "TX-1",
    practitioner: "Dr. Ana",
    document: null,
    review: { status: "requested", at: 100, by: "a@clinic.test" },
    revision: 100,
    renewal: null,
    history: [],
  };

  it("keeps open-form validation aligned with the updated license status", () => {
    expect(actionsFor(base)).toEqual(["verify", "decline"]);
    expect(
      actionsFor({
        ...base,
        review: {
          status: "verified",
          at: 200,
          by: "user_ana",
          expiresOn: "2027-06-30",
        },
      }),
    ).toEqual(["renew", "revoke"]);
    expect(
      actionsFor({
        ...base,
        review: {
          status: "verified",
          at: 200,
          by: "user_ana",
          expiresOn: "2027-06-30",
        },
        renewal: {
          number: "TX-2",
          practitioner: "Dr. Ana",
          document: null,
          at: 300,
          by: "a@clinic.test",
          declined: null,
        },
      }),
    ).toEqual(["verify_renewal", "decline_renewal", "revoke"]);
    expect(
      actionsFor({
        ...base,
        review: {
          status: "declined",
          at: 200,
          by: "user_ana",
          reason: "Invalid",
        },
      }),
    ).toEqual([]);
  });
});
