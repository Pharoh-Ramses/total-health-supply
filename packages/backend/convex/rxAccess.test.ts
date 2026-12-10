import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { STAFF } from "../testing";
import { api, internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-05T18:00:00Z"));
});
afterEach(() => vi.useRealTimers());

const verified = (expiresOn: string) => ({
  state: "TX",
  number: "D-1",
  practitioner: "Dr. Ada",
  review: { status: "verified" as const, at: 1, by: "user_staff", expiresOn },
});

async function buyerWith(client: Pick<Doc<"clients">, "membership" | "licenses">) {
  const t = convexTest(schema, modules);
  await t.withIdentity(STAFF).mutation(internal.seed.demo, {});
  const buyer = t.withIdentity({ subject: "buyer", email: "buyer@practice.example", emailVerified: true });
  const { clientId } = await buyer.mutation(api.members.join, {
    signup: {
      name: "Bright Clinic",
      licenseNumber: "123",
      licenseState: "TX",
      phone: "5125550100",
      address: { address1: "1 Main St", city: "Austin", state: "TX", postcode: "78701" },
      referral: { source: "search" },
    },
    savedSkuIds: [],
  });
  await t.run((ctx) => ctx.db.patch(clientId, client));
  return { t, buyer };
}

const approvedMember = { status: "approved" as const, approvedAt: 1, basis: "staff" as const };

test("a client with a current verified license and an approved membership sees Rx prices in any state", async () => {
  const { buyer } = await buyerWith({ membership: approvedMember, licenses: [verified("2027-06-30")] });
  expect(await buyer.query(api.commerce.rxAccess, {})).toEqual({ kind: "approved" });
});

test("a client without Rx approval is denied with the reason", async () => {
  const cases = [
    { client: { membership: approvedMember, licenses: [] }, reason: "no_license" },
    { client: { membership: approvedMember, licenses: [verified("2026-11-30")] }, reason: "expired" },
    {
      client: {
        membership: approvedMember,
        licenses: [{ state: "TX", number: "D-1", review: { status: "requested" as const, at: 1, by: "buyer" } }],
      },
      reason: "not_approved",
    },
    { client: { membership: { status: "pending" as const, requestedAt: 1 }, licenses: [verified("2027-06-30")] }, reason: "not_approved" },
  ];
  for (const { client, reason } of cases) {
    const { buyer } = await buyerWith(client as Pick<Doc<"clients">, "membership" | "licenses">);
    expect(await buyer.query(api.commerce.rxAccess, {})).toEqual({ kind: "denied", reason });
  }
});

test("a shopper with no client is denied, and a signed-out caller is refused", async () => {
  const t = convexTest(schema, modules);
  await t.withIdentity(STAFF).mutation(internal.seed.demo, {});
  const stranger = t.withIdentity({ subject: "stranger", email: "stranger@example.com", emailVerified: true });
  expect(await stranger.query(api.commerce.rxAccess, {})).toEqual({ kind: "denied", reason: "no_license" });
  await expect(t.query(api.commerce.rxAccess, {})).rejects.toThrow();
});
