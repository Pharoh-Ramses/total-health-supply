import { describe, expect, it } from "vitest";

import type { StaffLicense } from "@ths/backend/licenses";

import {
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
