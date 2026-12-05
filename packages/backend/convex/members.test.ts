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
  vi.useFakeTimers();
  now = 1_000_000;
  vi.spyOn(Date, "now").mockImplementation(() => (now += 1_000));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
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
    via: "signup",
    client: { name: "Bright Smiles Dental", membership: "pending", declineReason: null },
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
  expect(second).toEqual({ clientId: first.clientId, saved: 0, rxStates: [] });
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
  expect(approved).toMatchObject({ status: "approved", basis: "staff", by: "user_staff" });
  await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "approve" });
  expect(await membership()).toEqual(approved);
  expect(await ada.query(api.members.status, {})).toMatchObject({ client: { membership: "approved", declineReason: null } });

  await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "decline" });
  const declined = await membership();
  expect(declined).toMatchObject({ status: "declined", by: "user_staff" });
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
  await ada.mutation(api.members.requestPrices, {});
  const first = (await dump(staff)).requests[0];

  expect(await refusal(() => staff.mutation(internal.clients.closePriceRequest, { actor, requestId: first._id }))).toMatchObject({
    code: "incomplete_pricing",
  });
  await staff.mutation(internal.clients.setPrice, { actor, clientId, skuId: gloves, price: { kind: "retail" } });
  expect(await refusal(() => staff.mutation(internal.clients.closePriceRequest, { actor, requestId: first._id }))).toMatchObject({
    code: "incomplete_pricing",
  });
  expect((await dump(staff)).requests[0]).toEqual(first);

  await staff.mutation(internal.clients.setPrice, { actor, clientId, skuId: gloves, price: { kind: "staff", unitPrice: 9.5 } });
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
      place: "Austin, TX",
      license: { number: "D-12345", state: "TX" },
      possibleDuplicateOf: null,
      contact,
      address: { ...FORM.address, country: "US" },
      referral: FORM.referral,
      salesperson: null,
      savedCount: 1,
      hasOpenPriceRequest: true,
    }),
    expect.objectContaining({
      kind: "pricing",
      clientId,
      place: "Austin, TX",
      products: 1,
      priced: 0,
      membershipStatus: "pending",
      contact,
    }),
  ]);
  expect(queue[0].at).toBeLessThan(queue[1].at);

  await staff.mutation(internal.clients.setPrice, { actor, clientId, skuId: gloves, price: { kind: "staff", unitPrice: 9.5 } });
  await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "approve" });
  const pricing = await staff.query(api.clients.reviewQueue, {});
  expect(pricing).toEqual([
    expect.objectContaining({ kind: "pricing", products: 1, priced: 1, membershipStatus: "approved" }),
  ]);

  if (pricing[0].kind !== "pricing") throw new Error("expected a price request");
  await staff.mutation(internal.clients.closePriceRequest, { actor, requestId: pricing[0].requestId });
  expect(await staff.query(api.clients.reviewQueue, {})).toEqual([]);
  expect(await refusal(() => ada.query(api.clients.reviewQueue, {}))).toBeDefined();
});

test("join populates contactName, seeds missing customer addresses without overwriting existing ones, and shows place and contactName in reviewQueue", async () => {
  const { base, staff, ada } = await setup();
  const maria = await salesperson(staff, "Maria Lopez");
  const { clientId } = await ada.mutation(api.members.join, {
    signup: { ...FORM, contactName: "Dr. Ada Lovelace" },
    salespersonId: maria,
    savedSkuIds: [],
  });

  const customer = await ada.query(api.commerce.getCustomer, {});
  expect(customer).toMatchObject({
    firstName: "Dr.",
    lastName: "Ada Lovelace",
    shipping: {
      firstName: "Dr.",
      lastName: "Ada Lovelace",
      company: FORM.name,
      address1: "1 Main St",
      city: "Austin",
      state: "TX",
      postcode: "78701",
      country: "US",
      email: "ada@bright.example",
      phone: FORM.phone,
    },
    billing: {
      firstName: "Dr.",
      lastName: "Ada Lovelace",
      company: FORM.name,
      address1: "1 Main St",
      city: "Austin",
      state: "TX",
      postcode: "78701",
      country: "US",
      email: "ada@bright.example",
      phone: FORM.phone,
    },
  });

  expect(await ada.query(api.members.status, {})).toMatchObject({
    kind: "member",
    via: "signup",
    signup: { contactName: "Dr. Ada Lovelace" },
  });

  // Clearing customer name still shows signup.contactName as fallback in reviewQueue.
  await staff.run(async (ctx) => {
    await ctx.db.patch(customer!._id, { firstName: undefined, lastName: undefined });
  });
  const queue = await staff.query(api.clients.reviewQueue, {});
  expect(queue).toEqual([
    expect.objectContaining({
      kind: "membership",
      clientId,
      place: "Austin, TX",
      salesperson: { _id: maria, name: "Maria Lopez" },
      contact: { name: "Dr. Ada Lovelace", email: "ada@bright.example", phone: FORM.phone },
    }),
  ]);

  // Existing customer name and shipping address are never overwritten on join.
  const bob = base.withIdentity({ subject: "user_bob", email: "bob@other.example", emailVerified: true });
  await bob.mutation(api.commerce.ensureCustomer, { email: "bob@other.example", firstName: "Robert", lastName: "Smith" });
  const existingShipping = {
    firstName: "Robert",
    lastName: "Smith",
    address1: "99 Existing Way",
    city: "Dallas",
    state: "TX",
    postcode: "75201",
    country: "US",
  };
  await bob.mutation(api.commerce.saveAddresses, { shipping: existingShipping });
  await bob.mutation(api.members.join, {
    signup: { ...FORM, name: "North Clinic", contactName: "Bob Jones" },
    savedSkuIds: [],
  });
  const bobCustomer = await bob.query(api.commerce.getCustomer, {});
  expect(bobCustomer).toMatchObject({
    firstName: "Robert",
    lastName: "Smith",
    shipping: existingShipping,
    billing: {
      firstName: "Bob",
      lastName: "Jones",
      company: "North Clinic",
      address1: "1 Main St",
      city: "Austin",
      state: "TX",
      postcode: "78701",
      country: "US",
      email: "bob@other.example",
      phone: FORM.phone,
    },
  });
});

test("declined practices cannot save products or request prices, and editing or resubmitting transitions back to pending", async () => {
  const { staff, ada } = await setup();
  const gloves = await skuId(staff, "GLV-NIT-300");
  const gauze = await skuId(staff, "GAU-4X4-100");
  const { clientId } = await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [gloves] });

  await staff.mutation(internal.clients.decideMembership, {
    actor,
    clientId,
    decision: "decline",
    reason: "  License number could not be verified.  ",
  });
  expect(await ada.query(api.members.status, {})).toMatchObject({
    kind: "member",
    client: { membership: "declined", declineReason: "License number could not be verified." },
  });

  expect(await refusal(() => ada.mutation(api.members.saveProduct, { skuId: gauze }))).toMatchObject({
    code: "membership_declined",
  });
  expect(await refusal(() => ada.mutation(api.members.requestPrices, {}))).toMatchObject({
    code: "membership_declined",
  });

  // Joining again with identical fields and no resubmit keeps it declined.
  await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [] });
  expect(await ada.query(api.members.status, {})).toMatchObject({
    client: { membership: "declined", declineReason: "License number could not be verified." },
  });

  // Explicit resubmit transitions back to pending even if fields are unchanged.
  await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [], resubmit: true });
  expect(await ada.query(api.members.status, {})).toMatchObject({
    client: { membership: "pending", declineReason: null },
  });

  // Declining again, then changing a signup field also transitions back to pending.
  await staff.mutation(internal.clients.decideMembership, {
    actor,
    clientId,
    decision: "decline",
    reason: "Wrong state",
  });
  await ada.mutation(api.members.join, {
    signup: { ...FORM, licenseNumber: "D-99999" },
    savedSkuIds: [],
  });
  expect(await ada.query(api.members.status, {})).toMatchObject({
    client: { membership: "pending", declineReason: null },
    signup: { licenseNumber: "D-99999" },
  });

  // Once pending again, saving and requesting prices work.
  await ada.mutation(api.members.saveProduct, { skuId: gauze });
  expect(await ada.mutation(api.members.requestPrices, {})).toEqual({ skuCount: 2 });
});

test("members.status, reviewQueue, and overview.totals surface domain join requests alongside membership and pricing requests", async () => {
  const { base, staff, ada } = await setup();
  const gloves = await skuId(staff, "GLV-NIT-300");

  // Create and approve Bright Smiles Dental via Ada's signup.
  const { clientId: brightId } = await ada.mutation(api.members.join, {
    signup: { ...FORM, contactName: "Ada Lovelace" },
    savedSkuIds: [gloves],
  });
  await staff.mutation(internal.clients.decideMembership, {
    actor,
    clientId: brightId,
    decision: "approve",
    reason: "Verified TX dental board",
  });
  expect((await staff.run((ctx) => ctx.db.get(brightId)))?.membership).toMatchObject({
    status: "approved",
    basis: "staff",
    by: "user_staff",
    note: "Verified TX dental board",
  });

  // Create a second pending practice and an open price request on Bright.
  const carol = base.withIdentity({ subject: "user_carol", email: "carol@north.example", emailVerified: true });
  const { clientId: northId } = await carol.mutation(api.members.join, {
    signup: { ...FORM, name: "North Care Clinic" },
    savedSkuIds: [],
  });
  await ada.mutation(api.members.requestPrices, {});

  // Colleague Bob signs in on bright.example -> sees Bright Smiles Dental as a choice, nothing sent yet.
  const bob = base.withIdentity({ subject: "user_bob", email: "bob@bright.example", emailVerified: true });
  await bob.mutation(api.commerce.ensureCustomer, { email: "bob@bright.example", firstName: "Bob", lastName: "Ng" });
  expect(await bob.query(api.members.status, {})).toEqual({ kind: "none" });
  expect(await bob.query(api.members.domainMatches, {})).toEqual([
    { clientId: brightId, name: FORM.name, city: "Austin", state: "TX" },
  ]);
  expect((await refusal(() => bob.mutation(api.members.requestToJoin, { clientId: northId }))).code).toBe("not_found");

  // Bob chooses to ask to join Bright Smiles Dental.
  await bob.mutation(api.members.requestToJoin, { clientId: brightId });
  expect(await bob.query(api.members.status, {})).toEqual({
    kind: "join_requested",
    practices: [{ clientId: brightId, name: FORM.name, requestedAt: expect.any(Number) }],
  });

  const queue = await staff.query(api.clients.reviewQueue, {});
  expect(queue.map((item) => item.kind)).toEqual(["membership", "pricing", "join_request"]);
  expect(queue[2]).toMatchObject({
    kind: "join_request",
    clientId: brightId,
    clientName: FORM.name,
    email: "bob@bright.example",
    place: "Austin, TX",
    contact: { name: "Bob Ng", email: "bob@bright.example", phone: null },
  });

  const overview = await staff.query(api.overview.totals, {});
  expect(overview.requests).toEqual({
    membership: 1,
    pricing: 1,
    joinRequest: 1,
    rxRequest: 0,
    total: 3,
  });

  // Approving Bob links him and drops join_request from reviewQueue and overview.
  await staff.mutation(internal.clients.approveUser, { actor, clientId: brightId, email: "bob@bright.example" });
  expect(await bob.query(api.members.status, {})).toMatchObject({
    kind: "member",
    via: "request",
    client: { name: FORM.name, membership: "approved", declineReason: null },
  });
  expect((await staff.query(api.overview.totals, {})).requests).toEqual({
    membership: 1,
    pricing: 1,
    joinRequest: 0,
    rxRequest: 0,
    total: 2,
  });
  expect(northId).toBeDefined();
});

test("mergeIntoExisting transfers users, saved products, and open price requests, and deletes zero-order duplicates", async () => {
  const { staff, ada } = await setup();
  const gloves = await skuId(staff, "GLV-NIT-300");
  const gauze = await skuId(staff, "GAU-4X4-100");
  const lido = await skuId(staff, "LIDO-2-50");

  const acme = await existingClient(staff, "Acme Clinic", "acmeclinic");
  // Seed one shared saved product and an open price request on Acme.
  await staff.run(async (ctx) => {
    await ctx.db.insert("savedProducts", { clientId: acme, skuId: gloves, savedAt: 100, savedBy: "owner@acme.example" });
    await ctx.db.insert("priceRequests", {
      clientId: acme,
      requestedBy: "owner@acme.example",
      requestedAt: 100,
      skuIds: [gloves],
      status: { kind: "open" },
    });
  });

  // Ada signs up as a duplicate pending practice, saves gloves + gauze, and requests pricing.
  const { clientId: pendingId } = await ada.mutation(api.members.join, {
    signup: { ...FORM, name: "ACME Clinic, LLC" },
    savedSkuIds: [gloves, gauze],
  });
  await ada.mutation(api.members.requestPrices, {});

  // Guard checks.
  expect(
    await refusal(() =>
      staff.mutation(internal.clients.mergeIntoExisting, { actor, pendingClientId: acme, targetClientId: acme, licenseChoices: [] }),
    ),
  ).toMatchObject({ code: "same_client" });
  expect(
    await refusal(() =>
      staff.mutation(internal.clients.mergeIntoExisting, { actor, pendingClientId: acme, targetClientId: pendingId, licenseChoices: [] }),
    ),
  ).toMatchObject({ code: "already_approved" });

  const merged = await staff.mutation(internal.clients.mergeIntoExisting, {
    actor,
    pendingClientId: pendingId,
    targetClientId: acme,
    licenseChoices: [],
  });
  expect(merged).toEqual({ mergedInto: acme, deletedPending: true });

  // Pending duplicate is deleted; Ada is linked to Acme; saved products & open price request are merged cleanly.
  expect(await staff.run((ctx) => ctx.db.get(pendingId))).toBeNull();
  expect(await ada.query(api.members.status, {})).toMatchObject({
    kind: "member",
    via: "staff",
    client: { name: "Acme Clinic", membership: "approved" },
  });
  const acmeSaved = await staff.run((ctx) =>
    ctx.db.query("savedProducts").withIndex("by_client", (q) => q.eq("clientId", acme)).collect(),
  );
  expect(acmeSaved.map((r) => r.skuId).sort()).toEqual([gloves, gauze].sort());
  const acmeRequests = await staff.run((ctx) =>
    ctx.db.query("priceRequests").withIndex("by_client", (q) => q.eq("clientId", acme)).collect(),
  );
  expect(acmeRequests).toHaveLength(1);
  expect(acmeRequests[0].skuIds).toEqual([gloves, gauze]);

  // Merging when target has NO open price request patches pending's open price request to target.
  // And if pending has a storefrontOrder, pending is declined (not deleted) and its linked users marked removed.
  const { clientId: withOrderPendingId } = await staff.run(async (ctx) => {
    const id = await ctx.db.insert("clients", {
      slug: "acme-dup",
      name: "Acme Dup",
      status: "active",
      listsOtc: true,
      listsProviderOnly: false,
      hideSupplierIdentity: false,
      membership: { status: "pending", requestedAt: 200 },
    });
    await ctx.db.insert("clientUserLinks", {
      email: "dup@acme.example",
      clientId: id,
      status: { kind: "linked", at: 200, by: "user_dup", via: "signup" },
    });
    await ctx.db.insert("priceRequests", {
      clientId: id,
      requestedBy: "dup@acme.example",
      requestedAt: 200,
      skuIds: [lido],
      status: { kind: "open" },
    });
    const ths = (await ctx.db.query("storefronts").withIndex("by_slug", (q) => q.eq("slug", "ths")).unique())!;
    const cust = await ctx.db.insert("storefrontCustomers", {
      storefrontId: ths._id,
      email: "dup@acme.example",
      ordersCount: 1,
      totalSpent: 10,
    });
    const addr = {
      firstName: "Dup",
      lastName: "User",
      address1: "1 Main St",
      city: "Austin",
      state: "TX",
      postcode: "78701",
      country: "US",
    };
    await ctx.db.insert("storefrontOrders", {
      storefrontId: ths._id,
      customerId: cust,
      clientId: id,
      orderNumber: "ORD-DUP-1",
      status: "completed",
      email: "dup@acme.example",
      total: 10,
      currency: "USD",
      billing: addr,
      shipping: addr,
      lineItems: [],
      createdAt: 200,
    });
    return { clientId: id };
  });

  // Close Acme's existing open price request first so the patch-transfer branch is exercised too.
  await staff.mutation(internal.clients.setPrice, { actor, clientId: acme, skuId: gloves, price: { kind: "staff", unitPrice: 5 } });
  expect(await refusal(() => staff.mutation(internal.clients.closePriceRequest, { actor, requestId: acmeRequests[0]._id }))).toMatchObject({
    code: "incomplete_pricing",
  });
  await staff.mutation(internal.clients.setPrice, { actor, clientId: acme, skuId: gauze, price: { kind: "staff", unitPrice: 5 } });
  await staff.mutation(internal.clients.closePriceRequest, { actor, requestId: acmeRequests[0]._id });

  const keptResult = await staff.mutation(internal.clients.mergeIntoExisting, {
    actor,
    pendingClientId: withOrderPendingId,
    targetClientId: acme,
    licenseChoices: [],
  });
  expect(keptResult).toEqual({ mergedInto: acme, deletedPending: false });

  const keptPending = await staff.run((ctx) => ctx.db.get(withOrderPendingId));
  expect(keptPending?.membership).toMatchObject({
    status: "declined",
    by: "user_staff",
    reason: "Merged into Acme Clinic",
  });
  const pendingLinks = await staff.run((ctx) =>
    ctx.db.query("clientUserLinks").withIndex("by_client", (q) => q.eq("clientId", withOrderPendingId)).collect(),
  );
  expect(pendingLinks).toEqual([
    expect.objectContaining({ email: "dup@acme.example", status: expect.objectContaining({ kind: "removed", by: "user_staff" }) }),
  ]);
  const openOnAcme = await staff.run((ctx) =>
    ctx.db
      .query("priceRequests")
      .withIndex("by_client", (q) => q.eq("clientId", acme))
      .filter((q) => q.eq(q.field("status.kind"), "open"))
      .collect(),
  );
  expect(openOnAcme).toHaveLength(1);
  expect(openOnAcme[0].skuIds).toEqual([lido]);
});

test("lifecycle mutations schedule member emails once per transition and stay silent on idempotent repeats", async () => {
  const { staff, ada } = await setup();
  const gloves = await skuId(staff, "GLV-NIT-300");
  const scheduledEvents = async () =>
    await staff.run(async (ctx) => {
      const jobs = await ctx.db.system.query("_scheduled_functions").collect();
      return jobs.map((job) => (job.args[0] as { event: { kind: string } }).event);
    });

  const { clientId } = await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [gloves] });
  expect((await scheduledEvents()).map((e) => e.kind)).toEqual([
    "application_received",
    "application_staff_alert",
  ]);

  // Repeating join with same answers schedules nothing.
  await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [] });
  expect(await scheduledEvents()).toHaveLength(2);

  // Declining with reason schedules membership_declined; repeat schedules nothing.
  await staff.mutation(internal.clients.decideMembership, {
    actor,
    clientId,
    decision: "decline",
    reason: "Incomplete license",
  });
  expect((await scheduledEvents()).map((e) => e.kind)).toEqual([
    "application_received",
    "application_staff_alert",
    "membership_declined",
  ]);
  await staff.mutation(internal.clients.decideMembership, {
    actor,
    clientId,
    decision: "decline",
    reason: "Incomplete license",
  });
  expect(await scheduledEvents()).toHaveLength(3);

  // Resubmitting schedules staff alert with resubmitted: true.
  await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [], resubmit: true });
  const afterResubmit = await scheduledEvents();
  expect(afterResubmit).toHaveLength(4);
  expect(afterResubmit[3]).toMatchObject({ kind: "application_staff_alert", resubmitted: true });

  // Approving schedules membership_approved; closing price request schedules pricing_ready once.
  await ada.mutation(api.members.requestPrices, {});
  await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "approve" });
  const open = (await dump(staff)).requests[0];
  expect(await refusal(() => staff.mutation(internal.clients.closePriceRequest, { actor, requestId: open._id }))).toMatchObject({
    code: "incomplete_pricing",
  });
  expect((await scheduledEvents()).map((event) => event.kind)).not.toContain("pricing_ready");
  await staff.mutation(internal.clients.setPrice, { actor, clientId, skuId: gloves, price: { kind: "staff", unitPrice: 9.5 } });
  await staff.mutation(internal.clients.closePriceRequest, { actor, requestId: open._id });
  await staff.mutation(internal.clients.closePriceRequest, { actor, requestId: open._id });
  expect((await scheduledEvents()).map((e) => e.kind)).toEqual([
    "application_received",
    "application_staff_alert",
    "membership_declined",
    "application_staff_alert",
    "membership_approved",
    "pricing_ready",
  ]);
});

const DOCUMENT = {
  key: "license-documents/user_ada/0f8fad5b-d9cb-469f-a165-70867728950e",
  name: "tx-license.pdf",
  contentType: "application/pdf",
  size: 120_000,
};

/** The stamp of the state's license as staff would see it, or null when it has none. */
async function stampOf(t: Tester, clientId: Id<"clients">, state: string) {
  return await t.run(async (ctx) => (await ctx.db.get(clientId))!.licenses?.find((license) => license.state === state)?.review.at ?? null);
}

async function mailOf(t: Tester) {
  return await t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect()).map(
      (job) => (job.args[0] as { event: Record<string, unknown> & { kind: string } }).event,
    ),
  );
}

test("joining with Rx creates one requested license from the signup's license, joining without creates none, and the queue shows the type", async () => {
  const { base, staff, ada } = await setup();
  const bob = base.withIdentity({ subject: "user_bob", email: "bob@north.example", emailVerified: true });
  const rx = { practitioner: "Dr. Ada Lovelace", document: DOCUMENT };
  const { clientId } = await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [], rx });
  const { clientId: northId } = await bob.mutation(api.members.join, { signup: { ...FORM, name: "North Clinic" }, savedSkuIds: [] });

  const licensesOf = async (id: Id<"clients">) => await staff.run(async (ctx) => (await ctx.db.get(id))!.licenses ?? null);
  const written = await licensesOf(clientId);
  expect(written).toEqual([
    {
      state: "TX",
      number: "D-12345",
      practitioner: "Dr. Ada Lovelace",
      document: DOCUMENT,
      review: { status: "requested", at: expect.any(Number), by: "ada@bright.example" },
    },
  ]);
  expect(await licensesOf(northId)).toBeNull();

  await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [], rx: { practitioner: "Dr. Ada Lovelace" } });
  expect(await licensesOf(clientId)).toEqual(written);

  const mail = await mailOf(staff);
  expect(mail.find((event) => event.kind === "application_received" && event.to === "ada@bright.example")).toMatchObject({ rxState: "TX" });
  expect(mail.find((event) => event.kind === "application_staff_alert" && event.applicantEmail === "ada@bright.example")).toMatchObject({
    rx: { state: "TX", licenseNumber: "D-12345", practitioner: "Dr. Ada Lovelace", document: true },
  });
  expect(mail.find((event) => event.kind === "application_staff_alert" && event.applicantEmail === "bob@north.example")).not.toHaveProperty("rx");

  const queue = await staff.query(api.clients.reviewQueue, {});
  const cards = queue.flatMap((item) =>
    item.kind === "membership" ? [[item.clientName, item.applicationType, item.licenses.map((row) => row.state)]] : [],
  );
  expect(cards).toEqual([[FORM.name, "rx", ["TX"]], ["North Clinic", "general", []]]);
  expect(queue.find((item) => item.kind === "membership" && item.clientId === clientId)).toMatchObject({ licenses: [{ document: DOCUMENT }] });

  const status = await ada.query(api.members.status, {});
  expect(status).toMatchObject({
    kind: "member",
    client: { membership: "pending", receivedAt: expect.any(Number) },
    rx: {
      standing: { approved: [], requested: ["TX"], todo: "review_request" },
      licenses: [{ state: "TX", document: { name: "tx-license.pdf" }, review: { status: "requested" } }],
    },
  });
  expect(JSON.stringify(status)).not.toContain(DOCUMENT.key);

  // Deciding the license while the membership waits leaves it an Rx application, with the decision on the card.
  await staff.mutation(internal.clients.verifyLicense, {
    actor,
    clientId,
    state: "TX",
    number: "D-12345",
    expiresOn: "2030-06-30",
    reviewedAt: await stampOf(staff, clientId, "TX"),
  });
  expect((await staff.query(api.clients.reviewQueue, {})).find((item) => item.kind === "membership" && item.clientId === clientId)).toMatchObject({
    applicationType: "rx",
    licenses: [{ state: "TX", review: { status: "verified", expiresOn: "2030-06-30" }, history: [{ number: "D-12345", practitioner: "Dr. Ada Lovelace", document: DOCUMENT, review: { status: "requested" } }] }],
  });
});

test("requesting Rx approval needs a client user, refuses a state with a current verified license, and refuses a document outside the caller's prefix", async () => {
  const { base, staff, ada } = await setup();
  const eve = base.withIdentity({ subject: "user_eve", email: "eve@else.example", emailVerified: true });
  const request = { state: "ok", number: "O-77", practitioner: "Dr. Ada Lovelace" };
  expect((await refusal(() => eve.mutation(api.members.requestRxApproval, request))).code).toBe("no_client");

  const { clientId } = await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [] });
  await staff.mutation(internal.clients.verifyLicense, {
    actor,
    clientId,
    state: "TX",
    number: "D-12345",
    expiresOn: "2030-06-30",
    reviewedAt: await stampOf(staff, clientId, "TX"),
  });
  expect((await refusal(() => ada.mutation(api.members.requestRxApproval, { ...request, state: "TX" }))).code).toBe("already_approved");
  const foreign = { ...DOCUMENT, key: "license-documents/user_eve/0f8fad5b-d9cb-469f-a165-70867728950e" };
  expect((await refusal(() => ada.mutation(api.members.requestRxApproval, { ...request, document: foreign }))).code).toBe("invalid_document");
  const staffKey = { ...DOCUMENT, key: "license-documents/staff/0f8fad5b-d9cb-469f-a165-70867728950e" };
  expect((await refusal(() => ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [], rx: { practitioner: "Dr. A", document: staffKey } }))).code).toBe(
    "invalid_document",
  );

  await ada.mutation(api.members.requestRxApproval, request);
  const licenses = await staff.run(async (ctx) => (await ctx.db.get(clientId))!.licenses!);
  expect(licenses.map((license) => [license.state, license.review.status])).toEqual([
    ["OK", "requested"],
    ["TX", "verified"],
  ]);
  expect((await mailOf(staff)).filter((event) => event.kind === "rx_requested")).toEqual([
    expect.objectContaining({ state: "OK", licenseNumber: "O-77", practitioner: "Dr. Ada Lovelace", document: false }),
  ]);
});

test("an approved member's Rx request leaves the membership queue for its own item, counts in the overview, and leaves once staff answer", async () => {
  const { staff, ada } = await setup();
  const { clientId } = await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [] });
  await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "approve" });
  await ada.mutation(api.members.requestRxApproval, { state: "OK", number: "O-77", practitioner: "Dr. Ada Lovelace" });

  const queue = await staff.query(api.clients.reviewQueue, {});
  expect(queue).toEqual([
    expect.objectContaining({
      kind: "rx_request",
      clientId,
      membershipStatus: "approved",
      license: expect.objectContaining({ state: "OK", number: "O-77", requestedBy: "ada@bright.example" }),
      contact: expect.objectContaining({ email: "ada@bright.example" }),
    }),
  ]);
  expect((await staff.query(api.overview.totals, {})).requests).toMatchObject({ rxRequest: 1, total: 1 });
  expect((await staff.query(api.clients.directory, {})).find((row) => row._id === clientId)?.rx.todo).toBe("review_request");

  await staff.mutation(internal.clients.declineLicense, {
    actor,
    clientId,
    state: "OK",
    reason: "License number not found on the OK board",
    reviewedAt: (await stampOf(staff, clientId, "OK"))!,
  });
  expect(await staff.query(api.clients.reviewQueue, {})).toEqual([]);
  expect((await staff.query(api.overview.totals, {})).requests).toMatchObject({ rxRequest: 0, total: 0 });
  expect(await ada.query(api.members.status, {})).toMatchObject({
    rx: { licenses: [{ state: "OK", review: { status: "declined", reason: "License number not found on the OK board" } }] },
  });
  expect((await mailOf(staff)).filter((event) => event.kind === "rx_declined")).toEqual([
    expect.objectContaining({ to: "ada@bright.example", state: "OK" }),
  ]);
});

test("a license verified while the membership waits says it waits, and the approval email names the Rx approval", async () => {
  const { staff, ada } = await setup();
  const { clientId } = await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [], rx: { practitioner: "Dr. Ada Lovelace" } });
  await staff.mutation(internal.clients.verifyLicense, {
    actor,
    clientId,
    state: "TX",
    number: "D-12345",
    expiresOn: "2030-06-30",
    reviewedAt: await stampOf(staff, clientId, "TX"),
  });
  await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "approve" });

  const mail = await mailOf(staff);
  expect(mail.filter((event) => event.kind === "rx_approved")).toEqual([
    expect.objectContaining({ to: "ada@bright.example", state: "TX", membershipApproved: false }),
  ]);
  expect(mail.filter((event) => event.kind === "membership_approved")).toEqual([
    expect.objectContaining({ to: "ada@bright.example", rxApproved: [{ state: "TX", expiresOn: "2030-06-30" }] }),
  ]);
});

test("declining a membership declines its open Rx request in the one decline email, and reapplying with Rx asks again", async () => {
  const { staff, ada } = await setup();
  const { clientId } = await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [], rx: { practitioner: "Dr. Ada Lovelace" } });
  const decline = { actor, clientId, decision: "decline" as const, reason: "License not found on the TX board" };
  expect(await staff.mutation(internal.clients.decideMembership, decline)).toEqual({ rxClosed: ["TX"], rxReopened: [] });

  expect(await ada.query(api.members.status, {})).toMatchObject({
    client: { membership: "declined" },
    rx: {
      standing: { requested: [], todo: null },
      licenses: [
        {
          state: "TX",
          review: {
            status: "declined",
            reason: "Your membership application was declined. You can ask for prescription access again when you reapply.",
            cause: "membership",
          },
        },
      ],
    },
  });
  expect(await staff.query(api.clients.reviewQueue, {})).toEqual([]);
  expect((await staff.query(api.overview.totals, {})).requests).toMatchObject({ rxRequest: 0, total: 0 });
  const shopperMail = (await mailOf(staff)).filter((event) => event.to === "ada@bright.example");
  expect(shopperMail).toEqual([
    expect.objectContaining({ kind: "application_received" }),
    expect.objectContaining({ kind: "membership_declined", reason: decline.reason, rxClosed: ["TX"] }),
  ]);
  expect(await staff.mutation(internal.clients.decideMembership, decline)).toEqual({ rxClosed: [], rxReopened: [] });

  await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [], resubmit: true, rx: { practitioner: "Dr. Ada Lovelace" } });
  expect(await ada.query(api.members.status, {})).toMatchObject({
    client: { membership: "pending" },
    rx: { standing: { requested: ["TX"] }, licenses: [{ state: "TX", review: { status: "requested" } }] },
  });
});

test.each([
  ["approving a declined membership reopens the request its decline closed", "pending", ["decline", "approve"], "requested", undefined],
  [
    "ending an approved membership closes the open request with the revoke reason",
    "approved",
    ["decline"],
    "declined",
    "Your membership was revoked, so open prescription requests were closed. They resume if your membership is reinstated or you reapply.",
  ],
] as const)("%s", async (_name, start, decisions, status, reason) => {
  const { staff, ada } = await setup();
  const rx = { state: "OK", licenseNumber: "O-77", practitioner: "Dr. Ada Lovelace", document: DOCUMENT };
  const { clientId } = await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [], ...(start === "pending" ? { rx } : {}) });
  if (start === "approved") {
    await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "approve" });
    await ada.mutation(api.members.requestRxApproval, { state: "OK", number: "O-77", practitioner: rx.practitioner, document: DOCUMENT });
  }

  const results = [];
  for (const decision of decisions) results.push(await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision }));
  const [license] = await staff.run(async (ctx) => (await ctx.db.get(clientId))!.licenses!);
  expect({ number: license.number, practitioner: license.practitioner, document: license.document, status: license.review.status }).toEqual({
    number: "O-77",
    practitioner: "Dr. Ada Lovelace",
    document: DOCUMENT,
    status,
  });
  if (status === "declined") {
    expect(results).toEqual([{ rxClosed: ["OK"], rxReopened: [] }]);
    expect(license.review).toMatchObject({ reason, cause: "membership" });
    return;
  }
  expect(results).toEqual([
    { rxClosed: ["OK"], rxReopened: [] },
    { rxClosed: [], rxReopened: ["OK"] },
  ]);
  expect(license.review).toMatchObject({ status: "requested", by: "ada@bright.example" });
  expect(license.history?.map((row) => [row.number, row.review.status, "cause" in row.review ? row.review.cause : null])).toEqual([
    ["O-77", "requested", null],
    ["O-77", "declined", "membership"],
  ]);
  expect(await staff.query(api.clients.reviewQueue, {})).toEqual([
    expect.objectContaining({ kind: "rx_request", clientId, membershipStatus: "approved", license: expect.objectContaining({ state: "OK" }) }),
  ]);
  expect((await mailOf(staff)).find((event) => event.kind === "membership_approved")).toMatchObject({ rxReopened: ["OK"] });
});

test("a staff decline carries no membership cause, so approving a declined membership leaves it closed", async () => {
  const { staff, ada } = await setup();
  const { clientId } = await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [], rx: { practitioner: "Dr. Ada Lovelace" } });
  await staff.mutation(internal.clients.declineLicense, { actor, clientId, state: "TX", reason: "Not on the board", reviewedAt: (await stampOf(staff, clientId, "TX"))! });
  await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "decline" });
  expect(await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "approve" })).toEqual({ rxClosed: [], rxReopened: [] });
  expect(await ada.query(api.members.status, {})).toMatchObject({ rx: { licenses: [{ review: { status: "declined", reason: "Not on the board" } }] } });
  const [license] = await staff.run(async (ctx) => (await ctx.db.get(clientId))!.licenses!);
  expect(license.review).not.toHaveProperty("cause");
});

test("a member renews a current approval in the app, staff see a renewal card, and verifying or declining it mails the practice", async () => {
  const { staff, ada } = await setup();
  const { clientId } = await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [] });
  await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "approve" });
  await staff.mutation(internal.clients.verifyLicense, { actor, clientId, state: "TX", number: "D-12345", expiresOn: "2030-06-30", reviewedAt: null });
  const renewal = { state: "TX", number: "D-12345", practitioner: "Dr. Ada Lovelace", document: DOCUMENT };

  await ada.mutation(api.members.renewLicense, renewal);
  const [card] = await staff.query(api.clients.reviewQueue, {});
  expect(card).toMatchObject({
    kind: "rx_request",
    request: "renewal",
    license: {
      state: "TX",
      review: { status: "verified", expiresOn: "2030-06-30" },
      renewal: { number: "D-12345", practitioner: "Dr. Ada Lovelace", document: DOCUMENT, by: "ada@bright.example", declined: null },
      requestedBy: "ada@bright.example",
    },
    contact: { email: "ada@bright.example" },
  });
  if (card.kind !== "rx_request") throw new Error("expected an Rx request card");
  expect(card.license.revision).toBe(card.license.renewal!.at);
  expect((await staff.query(api.overview.totals, {})).requests).toMatchObject({ rxRequest: 1 });
  expect(await staff.query(api.overview.rxCounts, {})).toMatchObject({ requested: 1 });
  expect(await ada.query(api.members.status, {})).toMatchObject({
    rx: {
      standing: { approved: [{ state: "TX", expiresOn: "2030-06-30" }], renewing: ["TX"] },
      licenses: [{ state: "TX", renewal: { number: "D-12345", document: { name: "tx-license.pdf" }, declined: null } }],
    },
  });
  const sent = await mailOf(staff);
  expect(sent.find((event) => event.kind === "rx_requested")).toMatchObject({ renewal: true, state: "TX", document: true });
  expect(sent.filter((event) => event.kind === "rx_renewal_received")).toEqual([
    expect.objectContaining({ to: "ada@bright.example", state: "TX", expiresOn: "2030-06-30" }),
  ]);

  const decline = { actor, clientId, state: "TX", reason: "The scan is unreadable", reviewedAt: card.license.revision };
  await staff.mutation(internal.clients.declineRenewal, decline);
  expect(await staff.query(api.clients.reviewQueue, {})).toEqual([]);
  expect(await ada.query(api.members.status, {})).toMatchObject({
    rx: { standing: { approved: [{ state: "TX" }], renewing: [] }, licenses: [{ renewal: { declined: { reason: "The scan is unreadable" } } }] },
  });
  expect((await mailOf(staff)).filter((event) => event.kind === "rx_renewal_declined")).toEqual([
    expect.objectContaining({ to: "ada@bright.example", reason: "The scan is unreadable", expiresOn: "2030-06-30" }),
  ]);

  await ada.mutation(api.members.renewLicense, renewal);
  const [again] = await staff.query(api.clients.reviewQueue, {});
  if (again.kind !== "rx_request") throw new Error("expected an Rx request card");
  expect((await refusal(() => staff.mutation(internal.clients.verifyRenewal, { actor, clientId, state: "TX", expiresOn: "2032-06-30", reviewedAt: card.license.revision }))).code).toBe(
    "license_changed",
  );
  await staff.mutation(internal.clients.verifyRenewal, { actor, clientId, state: "TX", expiresOn: "2032-06-30", reviewedAt: again.license.revision });
  const [license] = (await staff.query(api.clients.detail, { clientId }))!.rx.licenses;
  expect(license).toMatchObject({ review: { status: "verified", expiresOn: "2032-06-30" }, renewal: null, document: DOCUMENT });
  expect(license.history.map((row) => [row.review.status, "reason" in row.review ? row.review.reason : null])).toEqual([
    ["verified", null],
    ["declined", "The scan is unreadable"],
  ]);
  expect((await mailOf(staff)).filter((event) => event.kind === "rx_renewal_verified")).toEqual([
    expect.objectContaining({ to: "ada@bright.example", expiresOn: "2032-06-30", membershipApproved: true }),
  ]);
});

test("approving a membership leaves its Rx request open for staff to decide", async () => {
  const { staff, ada } = await setup();
  const { clientId } = await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [], rx: { practitioner: "Dr. Ada Lovelace" } });
  expect(await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "approve" })).toEqual({ rxClosed: [], rxReopened: [] });
  expect(await staff.query(api.clients.reviewQueue, {})).toEqual([
    expect.objectContaining({ kind: "rx_request", clientId, membershipStatus: "approved", license: expect.objectContaining({ state: "TX" }) }),
  ]);
});

test("linking a duplicate moves every license, staff choose which license stays where both hold one, and a stale choice is refused", async () => {
  const { staff, ada } = await setup();
  const acme = await existingClient(staff, "Acme Clinic", "acmeclinic");
  await staff.mutation(internal.clients.verifyLicense, { actor, clientId: acme, state: "OK", number: "O-1", expiresOn: "2030-01-31", reviewedAt: null });
  const { clientId: pendingId } = await ada.mutation(api.members.join, {
    signup: { ...FORM, name: "ACME Clinic, LLC" },
    savedSkuIds: [],
    rx: { practitioner: "Dr. Ada Lovelace" },
  });
  await staff.mutation(internal.clients.verifyLicense, {
    actor,
    clientId: pendingId,
    state: "TX",
    number: "D-12345",
    expiresOn: "2030-06-30",
    reviewedAt: await stampOf(staff, pendingId, "TX"),
  });
  await ada.mutation(api.members.requestRxApproval, { state: "OK", number: "O-77", practitioner: "Dr. Ada Lovelace" });

  const dispositions = await staff.query(api.clients.licenseDispositions, { pendingClientId: pendingId, targetClientId: acme });
  expect(dispositions).toEqual([
    {
      state: "OK",
      kind: "conflict",
      pending: expect.objectContaining({ number: "O-77", review: expect.objectContaining({ status: "requested" }) }),
      target: expect.objectContaining({ number: "O-1", review: expect.objectContaining({ status: "verified" }) }),
      suggested: "target",
    },
    { state: "TX", kind: "moves", moving: expect.objectContaining({ number: "D-12345", review: expect.objectContaining({ status: "verified" }) }) },
  ]);
  const [ok] = dispositions;
  if (ok.kind !== "conflict") throw new Error("expected a conflict");
  const link = (keep: "pending" | "target") =>
    staff.mutation(internal.clients.mergeIntoExisting, {
      actor,
      pendingClientId: pendingId,
      targetClientId: acme,
      licenseChoices: [{ state: "OK", keep, pendingRevision: ok.pending.revision, targetRevision: ok.target.revision }],
    });

  expect((await refusal(() => staff.mutation(internal.clients.mergeIntoExisting, { actor, pendingClientId: pendingId, targetClientId: acme, licenseChoices: [] }))).code).toBe(
    "license_changed",
  );
  await ada.mutation(api.members.requestRxApproval, { state: "OK", number: "O-78", practitioner: "Dr. Ada Lovelace" });
  expect(await refusal(() => link("pending"))).toMatchObject({
    code: "license_changed",
    message: "These licenses changed while you were reviewing them. Check the states again before linking.",
  });
  expect((await staff.run(async (ctx) => (await ctx.db.get(acme))!.licenses!)).map((license) => license.state)).toEqual(["OK"]);

  const fresh = (await staff.query(api.clients.licenseDispositions, { pendingClientId: pendingId, targetClientId: acme }))[0];
  if (fresh.kind !== "conflict") throw new Error("expected a conflict");
  expect(
    await staff.mutation(internal.clients.mergeIntoExisting, {
      actor,
      pendingClientId: pendingId,
      targetClientId: acme,
      licenseChoices: [{ state: "OK", keep: "pending", pendingRevision: fresh.pending.revision, targetRevision: fresh.target.revision }],
    }),
  ).toEqual({ mergedInto: acme, deletedPending: true });
  const licenses = await staff.run(async (ctx) => (await ctx.db.get(acme))!.licenses!);
  expect(licenses.map((license) => [license.state, license.number, license.review.status, (license.history ?? []).map((row) => [row.number, row.review.status])])).toEqual([
    ["OK", "O-78", "requested", [["O-1", "verified"]]],
    ["TX", "D-12345", "verified", [["D-12345", "requested"]]],
  ]);
});

test("staff deciding on a request the shopper has since replaced are refused, and deciding on the latest one works", async () => {
  const { staff, ada } = await setup();
  const { clientId } = await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [], rx: { practitioner: "Dr. Ada Lovelace" } });
  const reviewed = (await stampOf(staff, clientId, "TX"))!;
  await ada.mutation(api.members.requestRxApproval, { state: "TX", number: "D-99999", practitioner: "Dr. Ada Lovelace" });

  const verify = { actor, clientId, state: "TX", number: "D-99999", expiresOn: "2030-06-30" };
  expect(await refusal(() => staff.mutation(internal.clients.verifyLicense, { ...verify, reviewedAt: reviewed }))).toMatchObject({
    code: "license_changed",
    message: "Not done: someone changed this license while your form was open. The row now shows the latest details. Check them and decide again.",
  });
  expect((await refusal(() => staff.mutation(internal.clients.declineLicense, { actor, clientId, state: "TX", reason: "No", reviewedAt: reviewed }))).code).toBe(
    "license_changed",
  );
  expect(await stampOf(staff, clientId, "TX")).not.toBe(reviewed);

  await staff.mutation(internal.clients.verifyLicense, { ...verify, reviewedAt: await stampOf(staff, clientId, "TX") });
  expect(await ada.query(api.members.status, {})).toMatchObject({
    rx: { licenses: [{ state: "TX", number: "D-99999", review: { status: "verified", expiresOn: "2030-06-30" } }] },
  });
});

test("an Rx request at signup can name a prescriber license other than the practice license, and is checked like a hub request", async () => {
  const { base, staff, ada } = await setup();
  const licensesOf = async (id: Id<"clients">) => await staff.run(async (ctx) => (await ctx.db.get(id))!.licenses ?? null);
  const rx = { practitioner: "Dr. Ada Lovelace", state: "ok", licenseNumber: " OK-77 " };

  expect((await refusal(() => ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [], rx: { ...rx, state: "ZZ" } }))).code).toBe("invalid_state");
  expect((await refusal(() => ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [], rx: { ...rx, licenseNumber: "  " } }))).code).toBe(
    "invalid_number",
  );
  expect((await refusal(() => ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [], rx: { ...rx, practitioner: " " } }))).code).toBe(
    "invalid_practitioner",
  );
  expect((await dump(staff)).clients.filter((client) => client.signup)).toEqual([]);

  const { clientId } = await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [], rx });
  expect(await licensesOf(clientId)).toEqual([
    { state: "OK", number: "OK-77", practitioner: "Dr. Ada Lovelace", review: { status: "requested", at: expect.any(Number), by: "ada@bright.example" } },
  ]);
  const mail = await mailOf(staff);
  expect(mail.find((event) => event.kind === "application_received")).toMatchObject({ rxState: "OK" });
  expect(mail.find((event) => event.kind === "application_staff_alert")).toMatchObject({
    licenseNumber: FORM.licenseNumber,
    licenseState: FORM.licenseState,
    rx: { state: "OK", licenseNumber: "OK-77", practitioner: "Dr. Ada Lovelace", document: false },
  });

  // Leaving the prescriber license out uses the practice license.
  const bob = base.withIdentity({ subject: "user_bob", email: "bob@north.example", emailVerified: true });
  const { clientId: northId } = await bob.mutation(api.members.join, {
    signup: { ...FORM, name: "North Clinic" },
    savedSkuIds: [],
    rx: { practitioner: "Dr. Bob" },
  });
  expect((await licensesOf(northId))?.map((license) => [license.state, license.number])).toEqual([["TX", "D-12345"]]);
});

test("the overview counts the clients on each Rx worklist", async () => {
  const { staff } = await setup();
  // Date.now is mocked near the epoch, so the business day is 1969-12-31.
  const client = (name: string, fields: { licenses?: Array<Record<string, unknown>>; rxHistory?: { orderCount: number; lastOrderAt: number } }) =>
    staff.run((ctx) =>
      ctx.db.insert("clients", {
        slug: name,
        name,
        status: "active",
        listsOtc: true,
        listsProviderOnly: false,
        hideSupplierIdentity: false,
        membership: { status: "approved", approvedAt: 1, basis: "order_history" },
        ...(fields as object),
      }),
    );
  const verified = (expiresOn: string) => ({ state: "TX", number: "N-1", review: { status: "verified", at: 1, by: "user_staff", expiresOn } });
  expect(await staff.query(api.overview.rxCounts, {})).toEqual({ requested: 0, license_needed: 0, expiring: 0, expired: 0 });
  await client("ordered-rx", { rxHistory: { orderCount: 3, lastOrderAt: 1 } });
  await client("asked", { licenses: [{ state: "TX", number: "N-1", practitioner: "Dr. A", review: { status: "requested", at: 1, by: "a@x.example" } }] });
  await client("ends-soon", { licenses: [verified("1970-01-10")] });
  await client("lapsed", { licenses: [verified("1969-06-30")] });
  await client("mixed-lapsed", {
    licenses: [
      verified("1969-06-30"),
      { state: "OK", number: "O-1", review: { status: "verified", at: 1, by: "user_staff", expiresOn: "2030-01-01" } },
    ],
  });
  await staff.run((ctx) =>
    ctx.db.insert("clients", {
      slug: "pending-verified",
      name: "Pending Verified",
      status: "active",
      listsOtc: true,
      listsProviderOnly: false,
      hideSupplierIdentity: false,
      membership: { status: "pending", requestedAt: 1 },
      licenses: [verified("1970-01-10")],
    }),
  );
  await client("current", { licenses: [verified("2030-01-01")] });
  expect(await staff.query(api.overview.rxCounts, {})).toEqual({ requested: 1, license_needed: 1, expiring: 1, expired: 2 });
});

test("reapplying for general supplies after a declined Rx application tags the new application General", async () => {
  const { staff, ada } = await setup();
  const { clientId } = await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [], rx: { practitioner: "Dr. Ada Lovelace" } });
  await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "decline", reason: "Check license" });
  // Ensure the reapply timestamp is strictly after the decline timestamp.
  await staff.run(async (ctx) => {
    const client = (await ctx.db.get(clientId))!;
    const licenses = client.licenses!.map((l) => ({ ...l, review: { ...l.review, at: 1 } }));
    await ctx.db.patch(clientId, { licenses });
  });
  await ada.mutation(api.members.join, { signup: FORM, savedSkuIds: [], resubmit: true });
  const [card] = await staff.query(api.clients.reviewQueue, {});
  expect(card).toMatchObject({ kind: "membership", clientId, applicationType: "general" });
});

test("reapplying resumes every held Rx request the applicant keeps, preserving credentials and documents", async () => {
  const { staff, ada } = await setup();
  const { clientId } = await ada.mutation(api.members.join, {
    signup: FORM,
    savedSkuIds: [],
    rx: { state: "TX", licenseNumber: "TX-1", practitioner: "Dr. Ada", document: DOCUMENT },
  });
  await ada.mutation(api.members.requestRxApproval, {
    state: "CO",
    number: "CO-99",
    practitioner: "Dr. Ben",
    document: DOCUMENT,
  });
  expect(await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "decline", reason: "Check license" })).toEqual({
    rxClosed: ["CO", "TX"],
    rxReopened: [],
  });

  // Reapplying with TX edited and CO in `resume` reopens both and keeps CO's document and practitioner.
  const reapplied = await ada.mutation(api.members.join, {
    signup: FORM,
    savedSkuIds: [],
    resubmit: true,
    rx: { state: "TX", licenseNumber: "TX-2", practitioner: "Dr. Ada" },
    resume: ["CO"],
  });
  expect(reapplied.rxStates).toEqual(["CO", "TX"]);
  const status = await ada.query(api.members.status, {});
  expect(status).toMatchObject({
    client: { membership: "pending" },
    rx: {
      standing: { requested: ["CO", "TX"] },
      licenses: [
        { state: "CO", number: "CO-99", practitioner: "Dr. Ben", document: { name: "tx-license.pdf" }, review: { status: "requested" } },
        { state: "TX", number: "TX-2", practitioner: "Dr. Ada", review: { status: "requested" } },
      ],
    },
  });
  expect((await mailOf(staff)).filter((event) => event.kind === "application_staff_alert").at(-1)).toMatchObject({
    resubmitted: true,
    rx: { state: "TX", licenseNumber: "TX-2" },
    rxResumed: ["CO"],
  });

  // Choosing General supplies only (no rx, no resume) resumes none.
  await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "decline", reason: "Try again" });
  const general = await ada.mutation(api.members.join, {
    signup: FORM,
    savedSkuIds: [],
    resubmit: true,
  });
  expect(general.rxStates).toEqual([]);
  expect(await ada.query(api.members.status, {})).toMatchObject({
    client: { membership: "pending" },
    rx: { standing: { requested: [] } },
  });
});

test("reapplying with an ordinary rx payload for a state with a held renewal on an expired approval never overwrites the held renewal", async () => {
  const { staff, ada } = await setup();
  const { clientId } = await ada.mutation(api.members.join, {
    signup: FORM,
    savedSkuIds: [],
    rx: { state: "TX", licenseNumber: "TX-1", practitioner: "Dr. Ada", document: DOCUMENT },
  });
  await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "approve" });
  await staff.mutation(internal.clients.verifyLicense, {
    actor,
    clientId,
    state: "TX",
    number: "TX-1",
    expiresOn: "2030-06-30",
    reviewedAt: await stampOf(staff, clientId, "TX"),
  });
  await ada.mutation(api.members.renewLicense, {
    state: "TX",
    number: "TX-REN-2",
    practitioner: "Dr. Ada, MD",
    document: DOCUMENT,
  });
  // Expire the prior TX approval, add an ordinary CO request, and decline membership so both are held.
  await ada.mutation(api.members.requestRxApproval, {
    state: "CO",
    number: "CO-99",
    practitioner: "Dr. Ben",
  });
  await staff.run(async (ctx) => {
    const doc = (await ctx.db.get(clientId))!;
    await ctx.db.patch(clientId, {
      licenses: doc.licenses!.map((license) =>
        license.state === "TX" && license.review.status === "verified"
          ? { ...license, review: { ...license.review, expiresOn: "2020-01-01" } }
          : license,
      ),
    });
  });
  await staff.mutation(internal.clients.decideMembership, { actor, clientId, decision: "decline", reason: "Check docs" });

  // Even if an ordinary rx input names TX alongside resume:["TX"], join must reopen the held TX renewal instead of replacing it.
  await ada.mutation(api.members.join, {
    signup: FORM,
    savedSkuIds: [],
    resubmit: true,
    rx: { state: "TX", licenseNumber: "TX-1", practitioner: "Dr. Ada" },
    resume: ["TX"],
  });
  const after = await staff.run(async (ctx) => (await ctx.db.get(clientId))!.licenses!);
  const tx = after.find((license) => license.state === "TX");
  expect(tx).toMatchObject({
    state: "TX",
    number: "TX-1",
    review: { status: "verified", expiresOn: "2020-01-01" },
    renewal: { number: "TX-REN-2", practitioner: "Dr. Ada, MD", document: DOCUMENT },
  });
  expect(tx?.renewal?.declined).toBeUndefined();
});
