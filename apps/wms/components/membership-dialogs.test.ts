import { describe, expect, it } from "vitest";

import type { StaffLicense } from "@ths/backend/licenses";

import {
  blockedConflictRenewal,
  blockedConflictRenewals,
  buildLicenseChoices,
  declinedText,
  dispositionsChanged,
  waitingAge,
  type StaffDisposition,
} from "./membership-dialogs";

function license(
  state: string,
  revision: number,
  number = `${state}-1`,
): StaffLicense {
  return {
    state,
    number,
    practitioner: "Dr. Ana",
    document: null,
    review: { status: "requested", at: revision, by: "a@clinic.test" },
    revision,
    renewal: null,
    history: [],
  };
}

describe("waitingAge", () => {
  it("counts calendar days on the viewer's clock", () => {
    const lastNight = new Date(2026, 11, 3, 23, 30).getTime();
    expect(waitingAge(lastNight, new Date(2026, 11, 4, 0, 15).getTime())).toBe(
      "Waiting 1 day · Dec 3, 2026",
    );
    expect(waitingAge(lastNight, new Date(2026, 11, 3, 23, 50).getTime())).toBe(
      "Arrived today · Dec 3, 2026",
    );
    expect(waitingAge(lastNight, new Date(2026, 11, 6, 9).getTime())).toBe(
      "Waiting 3 days · Dec 3, 2026",
    );
  });
});

describe("declinedText", () => {
  it("says which Rx requests closed with the membership", () => {
    expect(declinedText("Acme Clinic", [])).toBe(
      "Declined Acme Clinic. The practice was emailed.",
    );
    expect(declinedText("Acme Clinic", ["TX"])).toBe(
      "Declined Acme Clinic. Its TX Rx request closed with it. The practice was emailed.",
    );
    expect(declinedText("Acme Clinic", ["TX", "OK"], "revoke")).toBe(
      "Revoked Acme Clinic's membership. Its TX and OK Rx requests closed with it. The practice was emailed.",
    );
  });
});

describe("buildLicenseChoices and dispositionsChanged", () => {
  const dispositions: StaffDisposition[] = [
    { state: "CO", kind: "moves", moving: license("CO", 100) },
    {
      state: "TX",
      kind: "conflict",
      pending: license("TX", 200, "TX-NEW"),
      target: license("TX", 150, "TX-OLD"),
      suggested: "target",
    },
  ];

  it("defaults each conflict to suggested and applies staff overrides", () => {
    expect(buildLicenseChoices(dispositions, {})).toEqual([
      {
        state: "TX",
        keep: "target",
        pendingRevision: 200,
        targetRevision: 150,
      },
    ]);
    expect(buildLicenseChoices(dispositions, { TX: "pending" })).toEqual([
      {
        state: "TX",
        keep: "pending",
        pendingRevision: 200,
        targetRevision: 150,
      },
    ]);
  });

  it("detects revision or shape changes in live dispositions", () => {
    expect(dispositionsChanged(dispositions, dispositions)).toBe(false);
    expect(
      dispositionsChanged(
        [
          dispositions[0],
          {
            state: "TX",
            kind: "conflict",
            pending: license("TX", 201, "TX-NEW"),
            target: license("TX", 150, "TX-OLD"),
            suggested: "target",
          },
        ],
        dispositions,
      ),
    ).toBe(true);
    expect(dispositionsChanged([dispositions[0]], dispositions)).toBe(true);
  });
});

describe("blockedConflictRenewal and blockedConflictRenewals", () => {
  const withPendingRenewal = (
    state: string,
    revision: number,
  ): StaffLicense => ({
    ...license(state, revision),
    review: {
      status: "verified",
      at: revision - 10,
      by: "user_ana",
      expiresOn: "2027-06-30",
    },
    renewal: {
      number: `${state}-NEW`,
      practitioner: "Dr. Ana",
      document: null,
      at: revision,
      by: "a@clinic.test",
      declined: null,
    },
  });

  const withDeclinedRenewal = (
    state: string,
    revision: number,
  ): StaffLicense => ({
    ...withPendingRenewal(state, revision),
    renewal: {
      number: `${state}-NEW`,
      practitioner: "Dr. Ana",
      document: null,
      at: revision - 5,
      by: "a@clinic.test",
      declined: { at: revision, by: "user_ana", reason: "Not on board." },
    },
  });

  it("blocks linking when the unselected pending side has an unanswered renewal and links to its review card", () => {
    const conflict: Extract<StaffDisposition, { kind: "conflict" }> = {
      state: "TX",
      kind: "conflict",
      pending: withPendingRenewal("TX", 200),
      target: license("TX", 150),
      suggested: "pending",
    };

    // Choosing target drops pending's waiting renewal -> blocked, linking to pending client's Rx row (not show=rx_request, which excludes pending apps).
    expect(
      blockedConflictRenewal(conflict, "target", "client_pending", "client_target"),
    ).toEqual({
      state: "TX",
      unselectedSide: "pending",
      unselectedClientId: "client_pending",
      href: "/clients/client_pending#rx-TX",
    });

    // Choosing pending keeps the waiting renewal -> allowed.
    expect(
      blockedConflictRenewal(conflict, "pending", "client_pending", "client_target"),
    ).toBeNull();
  });

  it("blocks linking when the unselected target side has an unanswered renewal", () => {
    const conflict: Extract<StaffDisposition, { kind: "conflict" }> = {
      state: "OK",
      kind: "conflict",
      pending: license("OK", 200),
      target: withPendingRenewal("OK", 150),
      suggested: "target",
    };

    expect(
      blockedConflictRenewals(
        [conflict],
        { OK: "pending" },
        "client_pending",
        "client_target",
      ),
    ).toEqual([
      {
        state: "OK",
        unselectedSide: "target",
        unselectedClientId: "client_target",
        href: "/requests?show=rx_request#rx-client_target-OK",
      },
    ]);

    expect(
      blockedConflictRenewals(
        [conflict],
        {},
        "client_pending",
        "client_target",
      ),
    ).toEqual([]);
  });

  it("does not block when the unselected side's renewal was already declined, and blocks both ways when both sides wait", () => {
    const declinedOnly: Extract<StaffDisposition, { kind: "conflict" }> = {
      state: "CO",
      kind: "conflict",
      pending: withDeclinedRenewal("CO", 200),
      target: license("CO", 150),
      suggested: "target",
    };
    expect(
      blockedConflictRenewal(
        declinedOnly,
        "target",
        "client_pending",
        "client_target",
      ),
    ).toBeNull();

    const bothWaiting: Extract<StaffDisposition, { kind: "conflict" }> = {
      state: "AZ",
      kind: "conflict",
      pending: withPendingRenewal("AZ", 200),
      target: withPendingRenewal("AZ", 150),
      suggested: "target",
    };
    expect(
      blockedConflictRenewal(
        bothWaiting,
        "target",
        "client_pending",
        "client_target",
      )?.unselectedClientId,
    ).toBe("client_pending");
    expect(
      blockedConflictRenewal(
        bothWaiting,
        "pending",
        "client_pending",
        "client_target",
      )?.unselectedClientId,
    ).toBe("client_target");
  });
});
