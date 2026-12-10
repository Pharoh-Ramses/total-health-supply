import { expect, test } from "vitest";

import type { Id } from "../_generated/dataModel";
import type { License } from "./licenses";
import { buyerRx, paymentPlan, type CartLine } from "./payment";

const TODAY = "2026-12-05";
const gauze = { skuId: "sku_gauze" as Id<"skus">, class: "otc" } as const satisfies CartLine;
const tirzepatide = { skuId: "sku_tirz" as Id<"skus">, class: "provider_only" } as const satisfies CartLine;
const peptide = { skuId: "sku_pep" as Id<"skus">, class: "restricted" } as const satisfies CartLine;
const loose = { skuId: "sku_loose" as Id<"skus">, class: "unclassified" } as const satisfies CartLine;

const texas: License = {
  state: "TX",
  number: "D-1",
  practitioner: "Dr. Ada",
  review: { status: "verified", at: 1, by: "user_staff", expiresOn: "2027-06-30" },
};
const approvedMember = { membership: { status: "approved" as const, approvedAt: 1, basis: "staff" as const }, licenses: [texas] };
const rxFor = (shipToState: string) => buyerRx(approvedMember, shipToState, TODAY);

test.each([
  ["a general-only cart pays by card", [gauze], rxFor("TX"), { kind: "pay", method: "card", removed: [] }],
  ["general plus Rx with approval for the ship-to state pays by invoice", [gauze, tirzepatide], rxFor("TX"), { kind: "pay", method: "invoice", removed: [] }],
  ["Rx only with approval pays by invoice", [tirzepatide], rxFor("TX"), { kind: "pay", method: "invoice", removed: [] }],
  ["an unclassified line is never sold", [gauze, loose], rxFor("TX"), { kind: "pay", method: "card", removed: [{ skuId: loose.skuId, reason: "not_sold" }] }],
  ["a restricted line is never sold", [gauze, peptide], rxFor("TX"), { kind: "pay", method: "card", removed: [{ skuId: peptide.skuId, reason: "not_sold" }] }],
  [
    "an Rx line without approval leaves the general lines on card",
    [gauze, tirzepatide],
    buyerRx({ licenses: [] }, "TX", TODAY),
    { kind: "pay", method: "card", removed: [{ skuId: tirzepatide.skuId, reason: "no_license" }] },
  ],
  [
    "a TX approval does not cover a ship-to of OK",
    [gauze, tirzepatide],
    rxFor("OK"),
    { kind: "pay", method: "card", removed: [{ skuId: tirzepatide.skuId, reason: "other_state" }] },
  ],
  ["an Rx-only cart without approval has nothing to pay", [tirzepatide], rxFor("OK"), { kind: "nothing_to_pay", removed: [{ skuId: tirzepatide.skuId, reason: "other_state" }] }],
] as const)("%s", (_, lines, rx, plan) => {
  expect(paymentPlan(lines, rx)).toEqual(plan);
});

test("a verified license counts only while the membership is approved", () => {
  const pending = { ...approvedMember, membership: { status: "pending" as const, requestedAt: 1 } };
  expect(buyerRx(pending, "TX", TODAY)).toEqual({ kind: "denied", reason: "not_approved" });
  expect(buyerRx(null, "TX", TODAY)).toEqual({ kind: "denied", reason: "no_license" });
  expect(buyerRx(approvedMember, "TX", "2027-07-01")).toEqual({ kind: "denied", reason: "expired" });
});
