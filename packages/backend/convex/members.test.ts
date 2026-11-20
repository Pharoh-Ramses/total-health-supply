import { convexTest, type TestConvex } from "convex-test";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { STAFF } from "../testing";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { SignupInput } from "./lib/members";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
type Tester = TestConvex<typeof schema>;

const actor = { userId: "user_staff", orgId: "org_admin" };
const ADA = { subject: "user_ada", email: "Ada@Bright.Example", emailVerified: true };

const FORM: SignupInput = {
  name: "Bright Smiles Dental",
  licenseNumber: "D-12345",
  licenseState: "TX",
  phone: "512-555-0100",
  address: { address1: "1 Main St", city: "Austin", state: "TX", postcode: "78701" },
  referral: { source: "salesperson" },
};

let now = 1_000_000;
beforeEach(() => {
  now = 1_000_000;
  vi.spyOn(Date, "now").mockImplementation(() => (now += 1_000));
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function setup() {
  const base = convexTest(schema, modules);
  const staff = base.withIdentity(STAFF);
  await staff.mutation(internal.seed.demo, {});
  return { base, staff, ada: base.withIdentity(ADA) };
}

async function skuId(t: Tester, code: string): Promise<Id<"skus">> {
  return await t.run(async (ctx) => (await ctx.db.query("skus").withIndex("by_sku", (q) => q.eq("sku", code)).unique())!._id);
}

/** A SKU that exists but has no THS listing. */
async function unlistedSku(t: Tester): Promise<Id<"skus">> {
  return await t.run((ctx) =>
    ctx.db.insert("skus", { sku: "UNLISTED-1", title: "Unlisted", slug: "unlisted", distributionClass: "otc", status: "active" }),
  );
}

async function salesperson(t: Tester, name: string, active = true): Promise<Id<"salespeople">> {
  const id = await t.mutation(internal.salespeople.save, { actor, name });
  if (!active) await t.mutation(internal.salespeople.setActive, { actor, salespersonId: id, active });
  return id;
}

async function refusal(run: () => Promise<unknown>) {
  try {
    await run();
  } catch (error) {
    expect(error).toBeInstanceOf(ConvexError);
    const data = (error as ConvexError<unknown>).data;
    return (typeof data === "string" ? JSON.parse(data) : data) as { code: string; message: string; field?: string };
  }
  throw new Error("expected a refusal");
}

async function dump(t: Tester) {
  return await t.run(async (ctx) => ({
    clients: await ctx.db.query("clients").collect(),
    links: await ctx.db.query("clientUserLinks").collect(),
    names: await ctx.db.query("clientCompanyNames").collect(),
    saved: await ctx.db.query("savedProducts").collect(),
    requests: await ctx.db.query("priceRequests").collect(),
    customers: await ctx.db.query("storefrontCustomers").collect(),
    salespeople: await ctx.db.query("salespeople").collect(),
  }));
}

function existingClient(t: Tester, name: string, key: string) {
  return t.run(async (ctx) => {
    const clientId = await ctx.db.insert("clients", {
      slug: key,
      name,
      status: "active",
      listsOtc: true,
      listsProviderOnly: false,
      hideSupplierIdentity: false,
      membership: { status: "approved", approvedAt: 1, basis: "order_history" },
    });
    await ctx.db.insert("clientCompanyNames", { key, name, clientId });
    return clientId;
  });
}

test("joining creates a pending client with the signup, links the person, and saves the listed browser products", async () => {
  const { staff, ada } = await setup();
  const gloves = await skuId(staff, "GLV-NIT-300");
  const gauze = await skuId(staff, "GAU-4X4-100");
  const unlisted = await unlistedSku(staff);
  const maria = await salesperson(staff, "Maria Lopez");

  expect(await ada.query(api.members.status, {})).toEqual({ kind: "none" });
  const joined = await ada.mutation(api.members.join, {
    signup: FORM,
    salespersonId: maria,
    savedSkuIds: [gloves, gauze, gloves, unlisted, "not-an-id"],
  });
  expect(joined.saved).toBe(2);

  const { clients, links, names, saved, customers } = await dump(staff);
  const client = clients.find((row) => row._id === joined.clientId)!;
  expect(client).toMatchObject({
    name: "Bright Smiles Dental",
    slug: "brightsmilesdental",
    status: "active",
    listsOtc: true,
    listsProviderOnly: false,
    hideSupplierIdentity: false,
    membership: { status: "pending" },
    signup: {
      email: "ada@bright.example",
      licenseNumber: "D-12345",
      licenseState: "TX",
      address: { address1: "1 Main St", city: "Austin", state: "TX", postcode: "78701", country: "US" },
      referral: { source: "salesperson" },
      salespersonId: maria,
    },
  });
  expect(links).toEqual([
    expect.objectContaining({ email: "ada@bright.example", clientId: joined.clientId, status: expect.objectContaining({ kind: "linked", via: "signup", by: "user_ada" }) }),
  ]);
  expect(names).toEqual([expect.objectContaining({ key: "brightsmilesdental", name: "Bright Smiles Dental", clientId: joined.clientId })]);
  expect(saved.map((row) => [row.skuId, row.savedBy]).sort()).toEqual([[gauze, "ada@bright.example"], [gloves, "ada@bright.example"]].sort());
  expect(customers.filter((row) => row.clerkUserId === "user_ada")).toHaveLength(1);

  expect(await ada.query(api.members.status, {})).toMatchObject({
    kind: "member",
    client: { name: "Bright Smiles Dental", membership: "pending" },
    priceRequest: null,
  });
  const status = await ada.query(api.members.status, {});
  if (status.kind !== "member" || status.signup === null) throw new Error("A signup member gets their answers back.");
  const { salespersonId: answeredSalesperson, ...answers } = status.signup;
  expect(answeredSalesperson).toBe(maria);
  const beforeEdit = await dump(staff);
  await ada.mutation(api.members.join, { signup: answers, salespersonId: answeredSalesperson, savedSkuIds: [] });
  expect(await dump(staff)).toEqual(beforeEdit);
  const detail = await staff.query(api.clients.detail, { clientId: joined.clientId });
  expect(detail).toMatchObject({
    membership: { status: "pending" },
    signup: { licenseNumber: "D-12345", salesperson: { _id: maria, name: "Maria Lopez" } },
    possibleDuplicateOf: null,
  });
  expect(detail!.users).toEqual([expect.objectContaining({ email: "ada@bright.example", link: expect.objectContaining({ via: "signup" }) })]);
  expect((await staff.query(api.clients.directory, {})).find((row) => row._id === joined.clientId)).toMatchObject({
    membership: { status: "pending" },
    openPriceRequest: false,
  });
});

test("joining twice with the same answers changes nothing, and new answers update the same client", async () => {
  const { staff, ada } = await setup();
  const gloves = await skuId(staff, "GLV-NIT-300");
  const args = { signup: FORM, savedSkuIds: [gloves] };
  const first = await ada.mutation(api.members.join, args);
  const before = await dump(staff);
  expect(await ada.mutation(api.members.join, args)).toEqual(first);
  expect(await dump(staff)).toEqual(before);

  const maria = await salesperson(staff, "Maria Lopez");
  const second = await ada.mutation(api.members.join, {
    signup: { ...FORM, name: "Bright Smiles Family Dental", phone: "512-555-0199" },
    salespersonId: maria,
    savedSkuIds: [],
  });
  expect(second).toEqual({ clientId: first.clientId, saved: 0 });
  const after = await dump(staff);
  expect(after.clients).toHaveLength(before.clients.length);
  const client = after.clients.find((row) => row._id === first.clientId)!;
  const original = before.clients.find((row) => row._id === first.clientId)!;
  expect(client).toMatchObject({ name: "Bright Smiles Family Dental", signup: { phone: "512-555-0199", salespersonId: maria, at: original.signup!.at } });
  expect(client.membership).toEqual(original.membership);
  expect(after.saved).toEqual(before.saved);
});

test("joining refuses a person who already orders for a client they did not create", async () => {
  const { staff, ada } = await setup();
  const acme = await existingClient(staff, "Acme Clinic", "acmeclinic");
  await staff.mutation(internal.clients.inviteUser, { actor, clientId: acme, email: "ada@bright.example" });
  expect(await ada.query(api.members.status, {})).toMatchObject({ kind: "member", signup: null });
  const before = await dump(staff);
  expect(await refusal(() => ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [] }))).toMatchObject({ code: "already_member" });
  expect((await dump(staff)).clients).toEqual(before.clients);
});

test("joining under a name another client holds creates a new client, leaves the name alone, and flags the possible duplicate", async () => {
  const { staff, ada } = await setup();
  const acme = await existingClient(staff, "Acme Clinic", "acmeclinic");
  const joined = await ada.mutation(api.members.join, { signup: { ...FORM, name: "ACME Clinic, LLC" }, savedSkuIds: [] });
  expect(joined.clientId).not.toBe(acme);

  const { names, links } = await dump(staff);
  expect(names.map((row) => [row.name, row.clientId])).toEqual([["Acme Clinic", acme]]);
  expect(links.map((row) => row.clientId)).toEqual([joined.clientId]);
  expect(await staff.query(api.clients.detail, { clientId: joined.clientId })).toMatchObject({
    slug: "acmeclinic-2",
    possibleDuplicateOf: { _id: acme, name: "Acme Clinic" },
  });
  expect((await staff.query(api.clients.detail, { clientId: acme }))?.possibleDuplicateOf).toBeNull();
});

test("joining refuses an unverified email, a staff email, and a malformed form by field", async () => {
  const { base } = await setup();
  const unverified = base.withIdentity({ ...ADA, emailVerified: false });
  expect(await refusal(() => unverified.mutation(api.members.join, { signup: FORM, savedSkuIds: [] }))).toMatchObject({ code: "unverified_email" });
  const staffer = base.withIdentity({ subject: "user_j", email: "j@totalhealth.supply", emailVerified: true });
  expect(await refusal(() => staffer.mutation(api.members.join, { signup: FORM, savedSkuIds: [] }))).toMatchObject({ code: "staff_email" });
  const ada = base.withIdentity(ADA);
  expect(
    await refusal(() => ada.mutation(api.members.join, { signup: { ...FORM, address: { ...FORM.address, postcode: "1" } }, savedSkuIds: [] })),
  ).toMatchObject({ code: "invalid_signup", field: "address.postcode" });
});

test("saving and unsaving converge, and a product that is not listed is refused", async () => {
  const { staff, ada } = await setup();
  const gloves = await skuId(staff, "GLV-NIT-300");
  expect(await refusal(() => ada.mutation(api.members.saveProduct, { skuId: gloves }))).toMatchObject({ code: "no_client" });
  await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [] });

  await ada.mutation(api.members.saveProduct, { skuId: gloves });
  const once = (await dump(staff)).saved;
  await ada.mutation(api.members.saveProduct, { skuId: gloves });
  expect((await dump(staff)).saved).toEqual(once);
  expect(once).toHaveLength(1);

  const unlisted = await unlistedSku(staff);
  expect(await refusal(() => ada.mutation(api.members.saveProduct, { skuId: unlisted }))).toMatchObject({ code: "not_listed" });
  const lido = await skuId(staff, "LIDO-2-50");
  await staff.run(async (ctx) => {
    const ths = (await ctx.db.query("storefronts").withIndex("by_slug", (q) => q.eq("slug", "ths")).unique())!;
    const listing = await ctx.db
      .query("storefrontListings")
      .withIndex("by_storefront_sku", (q) => q.eq("storefrontId", ths._id).eq("skuId", lido))
      .unique();
    await ctx.db.patch(listing!._id, { active: false });
  });
  expect(await refusal(() => ada.mutation(api.members.saveProduct, { skuId: lido }))).toMatchObject({ code: "not_listed" });

  await ada.mutation(api.members.unsaveProduct, { skuId: gloves });
  expect((await dump(staff)).saved).toEqual([]);
  await ada.mutation(api.members.unsaveProduct, { skuId: gloves });
  expect((await dump(staff)).saved).toEqual([]);
});

test("a price request needs a saved product, opens once, and asking again changes it only when the saved set changed", async () => {
  const { staff, ada } = await setup();
  const gloves = await skuId(staff, "GLV-NIT-300");
  const gauze = await skuId(staff, "GAU-4X4-100");
  const { clientId } = await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [] });

  expect(await refusal(() => ada.mutation(api.members.requestPrices, {}))).toMatchObject({ code: "nothing_saved" });
  await ada.mutation(api.members.saveProduct, { skuId: gloves });
  expect(await ada.mutation(api.members.requestPrices, {})).toEqual({ skuCount: 1 });
  const opened = (await dump(staff)).requests;
  expect(opened).toEqual([
    expect.objectContaining({ clientId, requestedBy: "ada@bright.example", skuIds: [gloves], status: { kind: "open" } }),
  ]);

  expect(await ada.mutation(api.members.requestPrices, {})).toEqual({ skuCount: 1 });
  expect((await dump(staff)).requests).toEqual(opened);

  await ada.mutation(api.members.saveProduct, { skuId: gauze });
  expect(await ada.mutation(api.members.requestPrices, {})).toEqual({ skuCount: 2 });
  const replaced = (await dump(staff)).requests;
  expect(replaced).toHaveLength(1);
  expect(replaced[0]._id).toBe(opened[0]._id);
  expect(replaced[0].skuIds).toEqual([gloves, gauze]);
  expect(replaced[0].requestedAt).toBeGreaterThan(opened[0].requestedAt);

  expect(await ada.query(api.members.status, {})).toMatchObject({
    kind: "member",
    saved: [{ skuId: gauze }, { skuId: gloves }],
    priceRequest: { skuCount: 2, status: "open", requestedAt: replaced[0].requestedAt },
  });
  expect((await staff.query(api.clients.directory, {})).find((row) => row._id === clientId)?.openPriceRequest).toBe(true);
});

test("the shop's salesperson list holds only active salespeople, sorted by name", async () => {
  const { staff, ada } = await setup();
  const zoe = await salesperson(staff, "Zoe Park");
  await salesperson(staff, "Ben Ortiz", false);
  const amy = await salesperson(staff, "amy Chen");
  expect(await ada.query(api.members.salespeople, {})).toEqual([
    { _id: amy, name: "amy Chen" },
    { _id: zoe, name: "Zoe Park" },
  ]);
});

test("staff approve or decline a pending membership, a repeat decision changes nothing, and a client with no membership is refused", async () => {
  const { staff, ada } = await setup();
  const { clientId } = await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [] });
  const membership = async () => (await staff.run((ctx) => ctx.db.get(clientId)))!.membership;

  await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "approve" });
  const approved = await membership();
  expect(approved).toMatchObject({ status: "approved", basis: "staff" });
  await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "approve" });
  expect(await membership()).toEqual(approved);
  expect(await ada.query(api.members.status, {})).toMatchObject({ client: { membership: "approved" } });

  await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "decline" });
  const declined = await membership();
  expect(declined).toMatchObject({ status: "declined" });
  await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "decline" });
  expect(await membership()).toEqual(declined);

  const operator = await staff.run(async (ctx) => (await ctx.db.query("clients").withIndex("by_slug", (q) => q.eq("slug", "ths")).unique())!._id);
  expect(await refusal(() => staff.mutation(internal.clients.decideMembership, { actor, clientId: operator, decision: "approve" }))).toMatchObject({
    code: "no_membership",
  });
});

test("staff close a price request once, the client page lists the open one first, and the shop sees it closed", async () => {
  const { staff, ada } = await setup();
  const gloves = await skuId(staff, "GLV-NIT-300");
  const { clientId } = await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [gloves] });
  await staff.mutation(internal.clients.setPrice, { actor, clientId, skuId: gloves, price: { kind: "staff", unitPrice: 9.5 } });
  await ada.mutation(api.members.requestPrices, {});
  const first = (await dump(staff)).requests[0];

  await staff.mutation(internal.clients.closePriceRequest, { actor, requestId: first._id });
  const closed = (await dump(staff)).requests[0];
  expect(closed.status).toMatchObject({ kind: "closed", by: "user_staff" });
  await staff.mutation(internal.clients.closePriceRequest, { actor, requestId: first._id });
  expect((await dump(staff)).requests[0]).toEqual(closed);
  expect(await ada.query(api.members.status, {})).toMatchObject({ priceRequest: { status: "closed", skuCount: 1 } });

  await ada.mutation(api.members.requestPrices, {});
  const detail = (await staff.query(api.clients.detail, { clientId }))!;
  expect(detail.priceRequests.map((row) => row.status.kind)).toEqual(["open", "closed"]);
  expect(detail.priceRequests[0].products).toEqual([{ skuId: gloves, sku: "GLV-NIT-300", title: expect.any(String), negotiatedPrice: 9.5 }]);
  expect(detail.saved).toEqual([expect.objectContaining({ skuId: gloves, savedBy: "ada@bright.example", negotiatedPrice: 9.5 })]);
  expect(await ada.query(api.members.status, {})).toMatchObject({ priceRequest: { status: "open" } });
});

test("staff add and edit salespeople, a repeated add converges, archiving keeps attribution, and each counts its clients", async () => {
  const { staff, ada } = await setup();
  expect(await refusal(() => staff.mutation(internal.salespeople.save, { actor, name: "  " }))).toMatchObject({ code: "name_required" });

  const maria = await staff.mutation(internal.salespeople.save, { actor, name: " Maria  Lopez ", email: " Maria@TotalHealth.Supply " });
  const before = (await dump(staff)).salespeople;
  expect(before).toEqual([expect.objectContaining({ _id: maria, name: "Maria Lopez", email: "maria@totalhealth.supply", active: true })]);
  expect(await staff.mutation(internal.salespeople.save, { actor, name: "maria lopez", email: "maria@totalhealth.supply" })).toBe(maria);
  expect((await dump(staff)).salespeople).toEqual([expect.objectContaining({ _id: maria, name: "maria lopez" })]);
  expect(await staff.mutation(internal.salespeople.save, { actor, name: "Maria Lopez" })).toBe(maria);
  expect((await dump(staff)).salespeople).toEqual([
    expect.objectContaining({ _id: maria, name: "Maria Lopez", email: "maria@totalhealth.supply" }),
  ]);

  await staff.mutation(internal.salespeople.save, { actor, salespersonId: maria, name: "Maria Lopez", email: "" });
  const edited = (await dump(staff)).salespeople;
  expect(edited[0].email).toBeUndefined();
  await staff.mutation(internal.salespeople.save, { actor, salespersonId: maria, name: "Maria Lopez" });
  expect((await dump(staff)).salespeople).toEqual(edited);

  const ben = await staff.mutation(internal.salespeople.save, { actor, name: "Ben Ortiz" });
  await ada.mutation(api.members.join, { signup: FORM, salespersonId: maria, savedSkuIds: [] });
  await staff.mutation(internal.salespeople.setActive, { actor, salespersonId: maria, active: false });
  const archived = (await dump(staff)).salespeople;
  await staff.mutation(internal.salespeople.setActive, { actor, salespersonId: maria, active: false });
  expect((await dump(staff)).salespeople).toEqual(archived);

  expect(await staff.query(api.salespeople.list, {})).toEqual([
    { _id: ben, name: "Ben Ortiz", email: null, active: true, clientCount: 0 },
    { _id: maria, name: "Maria Lopez", email: null, active: false, clientCount: 1 },
  ]);
  expect(await ada.query(api.members.salespeople, {})).toEqual([{ _id: ben, name: "Ben Ortiz" }]);
});

test("member functions refuse anonymous callers, and the salesperson list refuses shoppers", async () => {
  const { base, ada } = await setup();
  await expect(base.query(api.members.status, {})).rejects.toThrow(/unauthenticated/);
  await expect(base.query(api.members.salespeople, {})).rejects.toThrow(/unauthenticated/);
  await expect(base.mutation(api.members.join, { signup: FORM, savedSkuIds: [] })).rejects.toThrow(/unauthenticated/);
  await expect(base.mutation(api.members.requestPrices, {})).rejects.toThrow(/unauthenticated/);
  await expect(ada.query(api.salespeople.list, {})).rejects.toThrow(/forbidden/);
});

test("the review queue lists a pending membership and an open price request with who to contact, and each leaves once staff decide", async () => {
  const { staff, ada } = await setup();
  const gloves = await skuId(staff, "GLV-NIT-300");
  const { clientId } = await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [gloves] });
  await ada.mutation(api.members.requestPrices, {});
  const contact = { name: null, email: "ada@bright.example", phone: FORM.phone };

  const queue = await staff.query(api.clients.reviewQueue, {});
  expect(queue).toEqual([
    expect.objectContaining({
      kind: "membership",
      clientId,
      clientName: FORM.name,
      license: { number: "D-12345", state: "TX" },
      possibleDuplicateOf: null,
      contact,
    }),
    expect.objectContaining({ kind: "pricing", clientId, products: 1, priced: 0, contact }),
  ]);
  expect(queue[0].at).toBeLessThan(queue[1].at);

  await staff.mutation(internal.clients.setPrice, { actor, clientId, skuId: gloves, price: { kind: "staff", unitPrice: 9.5 } });
  await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "approve" });
  const pricing = await staff.query(api.clients.reviewQueue, {});
  expect(pricing).toEqual([expect.objectContaining({ kind: "pricing", products: 1, priced: 1 })]);

  if (pricing[0].kind !== "pricing") throw new Error("expected a price request");
  await staff.mutation(internal.clients.closePriceRequest, { actor, requestId: pricing[0].requestId });
  expect(await staff.query(api.clients.reviewQueue, {})).toEqual([]);
  expect(await refusal(() => ada.query(api.clients.reviewQueue, {}))).toBeDefined();
});
