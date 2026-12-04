import { describe, expect, it } from "vitest";

import { declinedText, waitingAge } from "./membership-dialogs";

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
