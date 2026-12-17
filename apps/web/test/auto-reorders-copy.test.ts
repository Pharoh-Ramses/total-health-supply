import { expect, test } from "vitest";
import { unavailableIntro } from "../components/account/auto-reorders-format";

test("an available, approved practice gets the normal setup flow", () => {
  expect(unavailableIntro({ enabled: true, approved: true, hasPlans: false })).toBeNull();
});

test("unavailable auto-reorders never invite building a list or authorizing a schedule", () => {
  for (const state of [
    { enabled: false, approved: true },
    { enabled: false, approved: false },
    { enabled: true, approved: false },
  ]) {
    for (const hasPlans of [false, true]) {
      const intro = unavailableIntro({ ...state, hasPlans });
      expect(intro).not.toBeNull();
      expect(`${intro?.title} ${intro?.body}`).not.toMatch(/authorize|build your/i);
      expect(intro?.body).toMatch(/saved products/);
      expect(intro?.body).toMatch(/one-time order/);
      expect(intro?.body.includes("existing schedules")).toBe(hasPlans);
    }
  }
  expect(unavailableIntro({ enabled: false, approved: false, hasPlans: false })?.title).toMatch(/unavailable/);
  expect(unavailableIntro({ enabled: true, approved: false, hasPlans: false })?.title).toMatch(/approved/);
});
