import { describe, expect, it } from "vitest";

import {
  FORMER_STAFF_LABEL,
  buildStaffDirectory,
  resolveStaffName,
} from "./staff-names";

describe("buildStaffDirectory", () => {
  it("indexes active members by userId and skips invitations and blank names", () => {
    const directory = buildStaffDirectory(
      [
        { kind: "member", userId: "user_1", name: "  Alice Chen  " },
        { kind: "member", userId: "user_2", name: "Bob Lee" },
        { kind: "member", userId: "user_3", name: "   " },
        { kind: "invited" },
      ],
      "user_1",
    );

    expect(directory).toEqual({
      names: {
        user_1: "Alice Chen",
        user_2: "Bob Lee",
      },
      you: "user_1",
    });
  });
});

describe("resolveStaffName", () => {
  const staff = {
    names: {
      user_1: "Alice Chen",
      user_2: "Bob Lee",
      user_blank: "   ",
    },
    you: "user_1",
  };

  it("returns the member's name for known staff", () => {
    expect(resolveStaffName(staff, "user_1")).toBe("Alice Chen");
    expect(resolveStaffName(staff, "user_2")).toBe("Bob Lee");
  });

  it("uses selfLabel for the current viewer when requested", () => {
    expect(resolveStaffName(staff, "user_1", { selfLabel: "You" })).toBe("You");
    expect(resolveStaffName(staff, "user_1", { selfLabel: "you" })).toBe("you");
    expect(resolveStaffName(staff, "user_2", { selfLabel: "You" })).toBe(
      "Bob Lee",
    );
  });

  it("falls back to You for the viewer when absent from names", () => {
    expect(resolveStaffName({ names: {}, you: "user_1" }, "user_1")).toBe(
      "You",
    );
    expect(
      resolveStaffName({ names: {}, you: "user_1" }, "user_1", {
        selfLabel: "you",
      }),
    ).toBe("you");
  });

  it("renders Former staff for unknown, blank, or prototype-key ids", () => {
    expect(resolveStaffName(staff, "user_gone")).toBe(FORMER_STAFF_LABEL);
    expect(resolveStaffName(staff, "user_gone", { selfLabel: "You" })).toBe(
      FORMER_STAFF_LABEL,
    );
    expect(resolveStaffName(staff, "user_blank")).toBe(FORMER_STAFF_LABEL);
    expect(resolveStaffName(staff, "toString")).toBe(FORMER_STAFF_LABEL);
    expect(resolveStaffName(staff, "constructor")).toBe(FORMER_STAFF_LABEL);
  });
});
