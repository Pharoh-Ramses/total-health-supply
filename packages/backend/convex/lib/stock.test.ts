import { expect, test } from "vitest";

import { fold } from "./stock";

const level = (onHand: number, reserved: number) => ({ onHand, reserved });

test("a count below reserved is refused and a zero count with nothing reserved is allowed", () => {
  expect(fold(level(5, 3), { kind: "count", onHand: 2 })).toMatchObject({ ok: false, refusal: { code: "below_reserved", reserved: 3 } });
  expect(fold(level(5, 3), { kind: "count", onHand: 3 })).toEqual({ ok: true, level: level(3, 3) });
  expect(fold(level(5, 0), { kind: "count", onHand: 0 })).toEqual({ ok: true, level: level(0, 0) });
  expect(fold(level(5, 1), { kind: "count", onHand: 0 })).toMatchObject({ ok: false, refusal: { code: "below_reserved" } });
});

test("reserve takes only free units, and consume moves on-hand and reserved together", () => {
  expect(fold(level(2, 0), { kind: "reserve", quantity: 3 })).toMatchObject({ ok: false, refusal: { code: "short", available: 2 } });
  expect(fold(level(10, 0), { kind: "reserve", quantity: 4 })).toEqual({ ok: true, level: level(10, 4) });
  expect(fold(level(10, 4), { kind: "consume", quantity: 4 })).toEqual({ ok: true, level: level(6, 0) });
  expect(fold(level(10, 1), { kind: "consume", quantity: 2 })).toMatchObject({ ok: false });
  expect(fold(level(10, 1), { kind: "release", quantity: 2 })).toMatchObject({ ok: false, refusal: { code: "over_release" } });
});

test("quantities must be whole numbers", () => {
  expect(fold(level(Number.MAX_SAFE_INTEGER, 0), { kind: "receive", quantity: 1 })).toMatchObject({ ok: false, refusal: { code: "invalid_quantity" } });
  expect(fold(level(Number.MAX_SAFE_INTEGER, 0), { kind: "correct", delta: 1 })).toMatchObject({ ok: false, refusal: { code: "invalid_quantity" } });
  for (const quantity of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    expect(fold(level(10, 0), { kind: "receive", quantity })).toMatchObject({ ok: false, refusal: { code: "invalid_quantity" } });
  }
  expect(fold(level(10, 0), { kind: "count", onHand: 2.5 })).toMatchObject({ ok: false, refusal: { code: "invalid_quantity" } });
  expect(fold(level(10, 0), { kind: "correct", delta: 0 })).toMatchObject({ ok: false, refusal: { code: "invalid_quantity" } });
});

test("a correction cannot take on-hand under what orders reserved", () => {
  expect(fold(level(10, 8), { kind: "correct", delta: -3 })).toMatchObject({ ok: false, refusal: { code: "below_reserved" } });
  expect(fold(level(10, 8), { kind: "correct", delta: -2 })).toEqual({ ok: true, level: level(8, 8) });
  expect(fold(level(10, 8), { kind: "correct", delta: 5 })).toEqual({ ok: true, level: level(15, 8) });
});
