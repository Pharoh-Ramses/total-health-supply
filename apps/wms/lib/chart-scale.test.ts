import { describe, expect, it } from "vitest";

import {
  axisNumber,
  monthTicks,
  niceTicks,
  stepAt,
  stockSteps,
} from "./chart-scale";

describe("niceTicks", () => {
  it("covers the maximum with round steps from zero", () => {
    expect(niceTicks(48)).toEqual([0, 20, 40, 60]);
    expect(niceTicks(233.28)).toEqual([0, 100, 200, 300]);
    expect(niceTicks(3)).toEqual([0, 1, 2, 3]);
  });

  it("keeps whole-unit steps for tiny maxima and a visible scale for zero", () => {
    expect(niceTicks(1)).toEqual([0, 1]);
    expect(niceTicks(0)).toEqual([0, 1]);
  });
});

describe("axisNumber", () => {
  it("writes numbers in full under 10,000 and compact above", () => {
    expect(axisNumber(2500, "$")).toBe("$2,500");
    expect(axisNumber(12000)).toBe("12K");
  });
});

describe("stockSteps", () => {
  const newestFirst = [
    { at: 30, delta: -2, onHandBefore: 12, onHandAfter: 10 },
    { at: 20, delta: 0, onHandBefore: 12, onHandAfter: 12 },
    { at: 10, delta: 12, onHandBefore: 0, onHandAfter: 12 },
  ];

  it("orders the levels oldest first and starts before the oldest movement", () => {
    const series = stockSteps(newestFirst);
    expect(series.steps.map((s) => [s.at, s.value])).toEqual([
      [10, 12],
      [20, 12],
      [30, 10],
    ]);
    expect(series.start).toBe(0);
    expect(series.max).toBe(12);
    expect(series.min).toBe(0);
  });

  it("finds the level in force at a moment", () => {
    const { steps } = stockSteps(newestFirst);
    expect(stepAt(steps, 5)).toBeNull();
    expect(stepAt(steps, 25)?.value).toBe(12);
    expect(stepAt(steps, 99)?.value).toBe(10);
  });

  it("has no start when there are no movements", () => {
    expect(stockSteps([]).start).toBeNull();
  });
});

describe("monthTicks", () => {
  it("thins month starts to the room available", () => {
    const from = Date.UTC(2025, 0, 15);
    const to = Date.UTC(2026, 0, 15);
    expect(monthTicks(from, to, 12)).toHaveLength(12);
    const thinned = monthTicks(from, to, 4);
    expect(thinned.length).toBeLessThanOrEqual(4);
    expect(new Date(thinned[0]).toISOString().slice(0, 10)).toBe("2025-02-01");
  });
});
