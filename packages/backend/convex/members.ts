import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { clientUsers, customerName, freeSlug, greeted, linksFor, mailRx, namesForKey, openPriceRequest, pendingJoinPractices, saveLicenses } from "./clients";
import { ensureThsCustomer, shopperMemberships, thsAccount } from "./commerce";
import { shopperMutation, shopperQuery, type Shopper } from "./lib/access";
import { emailDomain, isStaffEmail, type ClientSignup } from "./lib/clients";
import { refuse } from "./lib/command";
import {
  businessDay,
  isCurrent,
  isHeldRenewal,
  licenseDocumentV,
  licensesOf,
  parseDocument,
  parseNumber,
  parseState,
  pendingRenewal,
  renewLicense as renewedLicenses,
  reopenHeld,
  requestLicense,
  rxStanding,
  shopperLicense,
  shopperLicenseV,
  rxStandingV,
  waitsOnStaff,
  type License,
  type LicenseDocument,
  type RequestInput,
} from "./lib/licenses";
import { joinPlan, parseSignup, sameSkuSet, signupInputV, splitContactName } from "./lib/members";
import { sameValue } from "./lib/sameValue";

function requireVerifiedEmail(shopper: Shopper): string {
  if (shopper.verifiedEmail === null) refuse("unverified_email", "Verify your email address first.");
  return shopper.verifiedEmail;
}

async function isActiveListing(ctx: QueryCtx, storefrontId: Id<"storefronts">, skuId: Id<"skus">): Promise<boolean> {
  const listing = await ctx.db
    .query("storefrontListings")
    .withIndex("by_storefront_sku", (q) => q.eq("storefrontId", storefrontId).eq("skuId", skuId))
    .unique();
  return listing?.active === true;
}

async function savedOf(ctx: QueryCtx, clientId: Id<"clients">) {
  return await ctx.db
    .query("savedProducts")
    .withIndex("by_client", (q) => q.eq("clientId", clientId))
    .collect();
}

async function saveSku(ctx: MutationCtx, clientId: Id<"clients">, skuId: Id<"skus">, email: string) {
  const held = await ctx.db
    .query("savedProducts")
    .withIndex("by_client_sku", (q) => q.eq("clientId", clientId).eq("skuId", skuId))
    .unique();
  if (!held) await ctx.db.insert("savedProducts", { clientId, skuId, savedAt: Date.now(), savedBy: email });
}

function shopperDocument(shopper: Shopper, document: LicenseDocument | undefined): LicenseDocument | undefined {
  return document ? parseDocument(document, { kind: "shopper", clerkUserId: shopper.clerkUserId }) : undefined;
}

/** The signup's Rx request applied to the client's licenses, or null when nothing changes. A state already approved keeps its license. */
function signupRequest(licenses: License[], input: RequestInput | null, at: number, email: string): License[] | null {
  if (!input) return null;
  const today = businessDay(at);
  if (
    licenses.some(
      (license) =>
        license.state === input.state &&
        (isCurrent(license, today) || isHeldRenewal(license) || pendingRenewal(license) !== null),
    )
  ) {
    return null;
  }
  return requestLicense(licenses, input, { at, by: email }, today)?.licenses ?? null;
}

/** The shopper's client for a write. Writes record the verified email, so an unverified shopper cannot make one. */
export async function requireMember(ctx: MutationCtx & { shopper: Shopper }) {
  const email = requireVerifiedEmail(ctx.shopper);
  const found = await thsAccount(ctx);
  if (!found) refuse("not_configured", "The THS storefront is not configured.");
  const clientId = (await shopperMemberships(ctx, ctx.shopper, found.customer))[0]?.clientId;
  if (!clientId) refuse("no_client", "Join as a member first.");
  return { clientId, email, storefrontId: found.storefront._id };
}

export const salespeople = shopperQuery({
  args: {},
  returns: v.array(v.object({ _id: v.id("salespeople"), name: v.string() })),
  handler: async (ctx) => {
    const rows = await ctx.db.query("salespeople").collect();
    return rows
      .filter((row) => row.active)
      .map((row) => ({ _id: row._id, name: row.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

/** The answers a practice gave when it joined, in the shape `join` takes. Present only to a person whose signup created the client, who alone may edit them. */
const signupAnswersV = v.object({
  name: v.string(),
  contactName: v.optional(v.string()),
  licenseNumber: v.string(),
  licenseState: v.string(),
  phone: v.string(),
  address: signupInputV.fields.address,
  referral: signupInputV.fields.referral,
  salespersonId: v.optional(v.id("salespeople")),
});

const membershipViaV = v.union(
  v.literal("invite"),
  v.literal("request"),
  v.literal("staff"),
  v.literal("signup"),
  v.literal("order_history"),
);

const statusV = v.union(
  v.object({ kind: v.literal("none") }),
  v.object({
    kind: v.literal("join_requested"),
    practices: v.array(
      v.object({
        clientId: v.id("clients"),
        name: v.string(),
        requestedAt: v.number(),
      }),
    ),
  }),
  v.object({
    kind: v.literal("member"),
    via: membershipViaV,
    client: v.object({
      name: v.string(),
      membership: v.union(v.literal("pending"), v.literal("approved"), v.literal("declined")),
      declineReason: v.union(v.string(), v.null()),
      /** When the practice first applied on the shop. Null for a client found in order history. */
      receivedAt: v.union(v.number(), v.null()),
      /** When the membership entered its current status: requested, approved, or declined. */
      membershipAt: v.number(),
    }),
    signup: v.union(v.null(), signupAnswersV),
    saved: v.array(v.object({ skuId: v.id("skus"), savedAt: v.number() })),
    priceRequest: v.union(
      v.null(),
      v.object({ requestedAt: v.number(), skuCount: v.number(), status: v.union(v.literal("open"), v.literal("closed")) }),
    ),
    rx: v.object({ standing: rxStandingV, licenses: v.array(shopperLicenseV) }),
  }),
);

function signupAnswers(name: string, signup: ClientSignup) {
  const { address1, address2, city, state, postcode } = signup.address;
  return {
    name,
    ...(signup.contactName ? { contactName: signup.contactName } : {}),
    licenseNumber: signup.licenseNumber,
    licenseState: signup.licenseState,
    phone: signup.phone,
    address: { address1, ...(address2 ? { address2 } : {}), city, state, postcode },
    referral: signup.referral,
    ...(signup.salespersonId ? { salespersonId: signup.salespersonId } : {}),
  };
}

const domainMatchV = v.object({
  clientId: v.id("clients"),
  name: v.string(),
  city: v.optional(v.string()),
  state: v.optional(v.string()),
});

/**
 * Approved practices whose users share the shopper's verified email domain, so
 * the shopper can choose one to ask to join or apply for a new practice.
 * Free-mail providers, staff emails, and practices the shopper already has a
 * link with are excluded.
 */
export const domainMatches = shopperQuery({
  args: {},
  returns: v.array(domainMatchV),
  handler: async (ctx) => {
    const email = ctx.shopper.verifiedEmail;
    const domain = email ? emailDomain(email) : null;
    if (!email || !domain || isStaffEmail(email)) return [];
    const found = await thsAccount(ctx);
    if (found) {
      const memberships = await shopperMemberships(ctx, ctx.shopper, found.customer);
      if (memberships.length > 0) return [];
    }
    const existing = new Set((await linksFor(ctx, email)).map((row) => row.clientId));
    const approved = await ctx.db
      .query("clients")
      .withIndex("by_membership", (q) => q.eq("membership.status", "approved"))
      .collect();
    const matches: Array<{ clientId: Id<"clients">; name: string; city?: string; state?: string }> = [];
    for (const client of approved) {
      if (existing.has(client._id)) continue;
      const users = await clientUsers(ctx, client._id);
      if (!users.some((user) => emailDomain(user.email) === domain)) continue;
      const address = client.company?.address ?? client.signup?.address;
      const city = address?.city?.trim() || undefined;
      const state = address?.state?.trim() || undefined;
      matches.push({ clientId: client._id, name: client.name, ...(city ? { city } : {}), ...(state ? { state } : {}) });
    }
    return matches.sort((a, b) => a.name.localeCompare(b.name) || a.clientId.localeCompare(b.clientId));
  },
});

/**
 * A shopper asks to join one approved practice whose users share their verified
 * email domain. Re-checks the domain match on write and creates a single
 * requested link; repeating it for the same practice changes nothing.
 */
export const requestToJoin = shopperMutation({
  args: { clientId: v.id("clients") },
  returns: v.object({ clientId: v.id("clients"), name: v.string() }),
  handler: async (ctx, { clientId }) => {
    const email = requireVerifiedEmail(ctx.shopper);
    if (isStaffEmail(email)) refuse("staff_email", "A staff email cannot join as a client.");
    const domain = emailDomain(email);
    if (!domain) refuse("domain_mismatch", "Your email domain does not match this practice.");
    const found = await thsAccount(ctx);
    const customer = found?.customer ?? (await ensureThsCustomer(ctx, ctx.shopper, { email }));
    const memberships = await shopperMemberships(ctx, ctx.shopper, customer);
    if (memberships.length > 0) refuse("already_member", "You already order for a client.");

    const client = await ctx.db.get(clientId);
    if (!client || client.membership?.status !== "approved") {
      refuse("not_found", "That practice is not available to join.");
    }
    const users = await clientUsers(ctx, client._id);
    if (!users.some((user) => emailDomain(user.email) === domain)) {
      refuse("domain_mismatch", "Your email domain does not match this practice.");
    }

    const existing = (await linksFor(ctx, email)).find((row) => row.clientId === clientId);
    if (existing?.status.kind === "requested") return { clientId, name: client.name };
    if (existing?.status.kind === "linked") refuse("already_member", "You already order for a client.");
    if (existing?.status.kind === "declined" || existing?.status.kind === "removed") {
      refuse("request_closed", "Your request to join this practice was closed. Contact customer care if you need access.");
    }

    await ctx.db.insert("clientUserLinks", {
      email,
      clientId,
      status: { kind: "requested", at: Date.now() },
    });
    return { clientId, name: client.name };
  },
});

/** Where the shopper stands in onboarding. The shop derives each onboarding step from this, not from stored flags. */
export const status = shopperQuery({
  args: {},
  returns: statusV,
  handler: async (ctx) => {
    const found = await thsAccount(ctx);
    if (!found) return { kind: "none" as const };
    const memberships = await shopperMemberships(ctx, ctx.shopper, found.customer);
    const [member] = memberships;
    const client = member ? await ctx.db.get(member.clientId) : null;
    if (!member || !client?.membership) {
      if (memberships.length === 0) {
        const practices = await pendingJoinPractices(ctx, ctx.shopper.verifiedEmail);
        if (practices.length > 0) return { kind: "join_requested" as const, practices };
      }
      return { kind: "none" as const };
    }

    const [saved, requests] = await Promise.all([
      savedOf(ctx, client._id),
      ctx.db
        .query("priceRequests")
        .withIndex("by_client", (q) => q.eq("clientId", client._id))
        .collect(),
    ]);
    const latest =
      requests.find((row) => row.status.kind === "open") ?? requests.sort((a, b) => b.requestedAt - a.requestedAt)[0];
    const licenses = licensesOf(client);
    return {
      kind: "member" as const,
      via: member.via,
      client: {
        name: client.name,
        membership: client.membership.status,
        declineReason: client.membership.status === "declined" ? (client.membership.reason ?? null) : null,
        receivedAt: client.signup?.at ?? null,
        membershipAt:
          client.membership.status === "pending"
            ? client.membership.requestedAt
            : client.membership.status === "approved"
              ? client.membership.approvedAt
              : client.membership.declinedAt,
      },
      rx: {
        standing: rxStanding(licenses, client.rxHistory, businessDay(Date.now())),
        licenses: licenses.map(shopperLicense),
      },
      signup: member.via === "signup" && client.signup ? signupAnswers(client.name, client.signup) : null,
      saved: saved.sort((a, b) => b.savedAt - a.savedAt).map((row) => ({ skuId: row.skuId, savedAt: row.savedAt })),
      priceRequest: latest
        ? { requestedAt: latest.requestedAt, skuCount: latest.skuIds.length, status: latest.status.kind }
        : null,
    };
  },
});

/**
 * Creates the shopper's client from the onboarding form, or updates the one
 * their own signup created. Joining never attaches a person to an existing
 * client, even one whose company key matches, because that would hand a
 * stranger its prices.
 */
export const join = shopperMutation({
  args: {
    signup: signupInputV,
    salespersonId: v.optional(v.id("salespeople")),
    savedSkuIds: v.array(v.string()),
    resubmit: v.optional(v.boolean()),
    /** Present when the practice asks for Rx approval. The prescriber's license defaults to the practice license above. */
    rx: v.optional(
      v.object({
        practitioner: v.string(),
        document: v.optional(licenseDocumentV),
        state: v.optional(v.string()),
        licenseNumber: v.optional(v.string()),
      }),
    ),
    /** Held Rx states closed with a declined membership that the applicant wants to reopen on reapply. */
    resume: v.optional(v.array(v.string())),
  },
  returns: v.object({ clientId: v.id("clients"), saved: v.number(), rxStates: v.array(v.string()) }),
  handler: async (ctx, args) => {
    const email = requireVerifiedEmail(ctx.shopper);
    if (isStaffEmail(email)) refuse("staff_email", "A staff email cannot join as a client.");
    const parsed = parseSignup(args.signup);
    if (!parsed.ok) throw new ConvexError({ code: "invalid_signup", field: parsed.field, message: parsed.message });
    const rxInput: RequestInput | null = args.rx
      ? {
          state: parseState(args.rx.state ?? parsed.signup.licenseState),
          number: parseNumber(args.rx.licenseNumber ?? parsed.signup.licenseNumber),
          practitioner: args.rx.practitioner,
          document: shopperDocument(ctx.shopper, args.rx.document),
        }
      : null;
    const resumeStates = [...new Set((args.resume ?? []).map(parseState))];
    const rxAlert = rxInput
      ? {
          rx: {
            state: rxInput.state,
            licenseNumber: rxInput.number,
            practitioner: rxInput.practitioner.trim(),
            document: rxInput.document !== undefined,
          },
        }
      : {};
    if (args.salespersonId && !(await ctx.db.get(args.salespersonId))) refuse("not_found", "Salesperson not found.");

    const found = await thsAccount(ctx);
    const parsedName = splitContactName(parsed.signup.contactName);
    const existingCustomer = found?.customer ?? null;
    const customer =
      existingCustomer ??
      (await ensureThsCustomer(ctx, ctx.shopper, {
        email,
      }));
    const plan = joinPlan(await shopperMemberships(ctx, ctx.shopper, customer));
    if (plan.kind === "refuse") refuse("already_member", "You already order for a client.");

    const { name, key, ...answers } = parsed.signup;
    const customerPatch: Partial<
      Pick<Doc<"storefrontCustomers">, "firstName" | "lastName" | "shipping" | "billing">
    > = {};
    if (!customer.firstName && !customer.lastName && parsedName.firstName) {
      customerPatch.firstName = parsedName.firstName;
      if (parsedName.lastName) customerPatch.lastName = parsedName.lastName;
    }
    if (!customer.shipping || !customer.billing) {
      const seededAddress = {
        firstName: parsedName.firstName ?? customer.firstName ?? "",
        lastName: parsedName.firstName ? (parsedName.lastName ?? "") : (customer.lastName ?? ""),
        company: name,
        address1: answers.address.address1,
        ...(answers.address.address2 ? { address2: answers.address.address2 } : {}),
        city: answers.address.city,
        state: answers.address.state,
        postcode: answers.address.postcode,
        country: answers.address.country,
        email,
        phone: answers.phone,
      };
      if (!customer.shipping) customerPatch.shipping = seededAddress;
      if (!customer.billing) customerPatch.billing = seededAddress;
    }
    if (Object.keys(customerPatch).length > 0) {
      await ctx.db.patch(customer._id, customerPatch);
    }

    const now = Date.now();
    const signup = (at: number): ClientSignup => ({
      at,
      email,
      ...answers,
      ...(args.salespersonId ? { salespersonId: args.salespersonId } : {}),
    });
    const contactName = answers.contactName ?? (customerName(customer) || undefined);

    let clientId: Id<"clients">;
    let finalLicenses: License[] = [];
    if (plan.kind === "update") {
      clientId = plan.clientId;
      const client = await ctx.db.get(clientId);
      if (!client) refuse("not_found", "Client not found.");
      const fields = { name, signup: signup(client.signup?.at ?? now) };
      const changed = !sameValue({ name: client.name, signup: client.signup }, fields);
      const reapply = client.membership?.status === "declined" && (args.resubmit === true || changed || resumeStates.length > 0);
      let nextLicenses = licensesOf(client);
      let licensesChanged = false;
      let resumed: string[] = [];
      if (reapply) {
        const otherResume = resumeStates.filter(
          (state) =>
            state !== rxInput?.state ||
            nextLicenses.some((license) => license.state === state && isHeldRenewal(license)),
        );
        if (otherResume.length > 0) {
          const reopened = reopenHeld(nextLicenses, otherResume, now, () => email);
          if (reopened) {
            nextLicenses = reopened.licenses;
            resumed = reopened.states;
            licensesChanged = true;
          }
        }
      }
      const afterRx = signupRequest(nextLicenses, rxInput, now, email);
      if (afterRx) {
        nextLicenses = afterRx;
        licensesChanged = true;
      }
      if (licensesChanged) await saveLicenses(ctx, clientId, nextLicenses);
      finalLicenses = nextLicenses;
      if (reapply) {
        await ctx.db.patch(clientId, {
          ...fields,
          membership: { status: "pending", requestedAt: now },
        });
        await ctx.scheduler.runAfter(0, internal.memberMail.send, {
          event: {
            kind: "application_staff_alert",
            clientName: name,
            applicantEmail: email,
            ...(contactName ? { contactName } : {}),
            licenseNumber: answers.licenseNumber,
            licenseState: answers.licenseState,
            city: answers.address.city,
            state: answers.address.state,
            resubmitted: true,
            ...(afterRx ? rxAlert : {}),
            ...(resumed.length > 0 ? { rxResumed: resumed } : {}),
          },
        });
      } else {
        if (changed) await ctx.db.patch(clientId, fields);
        if (afterRx && rxInput) {
          await ctx.scheduler.runAfter(0, internal.memberMail.send, {
            event: {
              kind: "rx_requested",
              clientName: name,
              applicantEmail: email,
              ...(contactName ? { contactName } : {}),
              state: rxInput.state,
              licenseNumber: rxInput.number,
              practitioner: rxInput.practitioner.trim(),
              document: rxInput.document !== undefined,
            },
          });
        }
      }
    } else {
      clientId = await ctx.db.insert("clients", {
        slug: await freeSlug(ctx, key),
        name,
        status: "active",
        listsOtc: true,
        listsProviderOnly: false,
        hideSupplierIdentity: false,
        membership: { status: "pending", requestedAt: now },
        signup: signup(now),
      });
      const licenses = signupRequest([], rxInput, now, email);
      if (licenses) {
        await saveLicenses(ctx, clientId, licenses);
        finalLicenses = licenses;
      }
      await ctx.db.insert("clientUserLinks", {
        email,
        clientId,
        status: { kind: "linked", at: now, by: ctx.shopper.clerkUserId, via: "signup" },
      });
      await ctx.scheduler.runAfter(0, internal.memberMail.send, {
        event: {
          kind: "application_received",
          to: email,
          clientName: name,
          ...(contactName ? { contactName } : {}),
          ...(rxInput ? { rxState: rxInput.state } : {}),
        },
      });
      await ctx.scheduler.runAfter(0, internal.memberMail.send, {
        event: {
          kind: "application_staff_alert",
          clientName: name,
          applicantEmail: email,
          ...(contactName ? { contactName } : {}),
          licenseNumber: answers.licenseNumber,
          licenseState: answers.licenseState,
          city: answers.address.city,
          state: answers.address.state,
          ...rxAlert,
        },
      });
    }
    if ((await namesForKey(ctx, key)).length === 0) await ctx.db.insert("clientCompanyNames", { key, name, clientId });

    const storefrontId = customer.storefrontId;
    const saved = new Set<Id<"skus">>();
    for (const raw of args.savedSkuIds) {
      const skuId = ctx.db.normalizeId("skus", raw);
      if (!skuId || saved.has(skuId) || !(await isActiveListing(ctx, storefrontId, skuId))) continue;
      await saveSku(ctx, clientId, skuId, email);
      saved.add(skuId);
    }
    const rxStates = finalLicenses.filter(waitsOnStaff).map((license) => license.state);
    return { clientId, saved: saved.size, rxStates };
  },
});

async function refuseIfDeclined(ctx: MutationCtx, clientId: Id<"clients">) {
  const client = await ctx.db.get(clientId);
  if (client?.membership?.status === "declined") {
    refuse(
      "membership_declined",
      "Your practice membership was declined. Update your practice details to reapply or contact customer care.",
    );
  }
}

/**
 * A client user asks for Rx approval in one state. A new request replaces a
 * requested, declined, or revoked entry for that state, and it is refused
 * while a current verified license covers the state.
 */
export const requestRxApproval = shopperMutation({
  args: { state: v.string(), number: v.string(), practitioner: v.string(), document: v.optional(licenseDocumentV) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { clientId, email } = await requireMember(ctx);
    await refuseIfDeclined(ctx, clientId);
    const client = await ctx.db.get(clientId);
    if (!client) refuse("not_found", "Client not found.");
    const at = Date.now();
    const changed = requestLicense(
      licensesOf(client),
      { ...args, document: shopperDocument(ctx.shopper, args.document) },
      { at, by: email },
      businessDay(at),
    );
    if (!changed) return null;
    await saveLicenses(ctx, clientId, changed.licenses);
    const { license } = changed;
    const contactName = client.signup?.email === email ? client.signup.contactName : undefined;
    await ctx.scheduler.runAfter(0, internal.memberMail.send, {
      event: {
        kind: "rx_requested",
        clientName: client.name,
        applicantEmail: email,
        ...(contactName ? { contactName } : {}),
        state: license.state,
        licenseNumber: license.number,
        practitioner: license.practitioner ?? "",
        document: license.document !== undefined,
      },
    });
    return null;
  },
});

/**
 * A client user sends the renewed license for a current approval. The
 * approval stays in force while staff check it. Sending again replaces a
 * pending or declined renewal. An expired approval takes `requestRxApproval`.
 */
export const renewLicense = shopperMutation({
  args: {
    state: v.string(),
    number: v.string(),
    practitioner: v.string(),
    document: v.optional(licenseDocumentV),
    removeDocument: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { clientId, email } = await requireMember(ctx);
    await refuseIfDeclined(ctx, clientId);
    const client = await ctx.db.get(clientId);
    if (!client) refuse("not_found", "Client not found.");
    const at = Date.now();
    const today = businessDay(at);
    const changed = renewedLicenses(
      licensesOf(client),
      { ...args, document: shopperDocument(ctx.shopper, args.document) },
      { at, by: email },
      today,
    );
    if (!changed) return null;
    await saveLicenses(ctx, clientId, changed.licenses);
    const { state, review, renewal } = changed.license;
    const contactName = client.signup?.email === email ? client.signup.contactName : undefined;
    await ctx.scheduler.runAfter(0, internal.memberMail.send, {
      event: {
        kind: "rx_requested",
        clientName: client.name,
        applicantEmail: email,
        ...(contactName ? { contactName } : {}),
        state,
        licenseNumber: renewal!.number,
        practitioner: renewal!.practitioner,
        document: renewal!.document !== undefined,
        renewal: true,
      },
    });
    await mailRx(ctx, client, (to, name) => ({
      kind: "rx_renewal_received",
      to,
      clientName: client.name,
      ...greeted(name),
      state,
      expiresOn: review.expiresOn,
      stillCurrent: review.expiresOn >= today,
      membershipApproved: client.membership?.status === "approved",
    }));
    return null;
  },
});

export const saveProduct = shopperMutation({
  args: { skuId: v.id("skus") },
  returns: v.null(),
  handler: async (ctx, { skuId }) => {
    const { clientId, email, storefrontId } = await requireMember(ctx);
    await refuseIfDeclined(ctx, clientId);
    if (!(await isActiveListing(ctx, storefrontId, skuId))) refuse("not_listed", "This product is not for sale.");
    await saveSku(ctx, clientId, skuId, email);
    return null;
  },
});

export const unsaveProduct = shopperMutation({
  args: { skuId: v.id("skus") },
  returns: v.null(),
  handler: async (ctx, { skuId }) => {
    const { clientId } = await requireMember(ctx);
    const held = await ctx.db
      .query("savedProducts")
      .withIndex("by_client_sku", (q) => q.eq("clientId", clientId).eq("skuId", skuId))
      .unique();
    if (held) await ctx.db.delete(held._id);
    return null;
  },
});

/** Opens a price request for the client's saved products, or brings its open one up to date. */
export const requestPrices = shopperMutation({
  args: {},
  returns: v.object({ skuCount: v.number() }),
  handler: async (ctx) => {
    const { clientId, email } = await requireMember(ctx);
    await refuseIfDeclined(ctx, clientId);
    const skuIds = (await savedOf(ctx, clientId)).sort((a, b) => a.savedAt - b.savedAt).map((row) => row.skuId);
    if (skuIds.length === 0) refuse("nothing_saved", "Save at least one product before requesting pricing.");
    const open = await openPriceRequest(ctx, clientId);
    if (!open) {
      await ctx.db.insert("priceRequests", { clientId, requestedBy: email, requestedAt: Date.now(), skuIds, status: { kind: "open" } });
    } else if (!sameSkuSet(open.skuIds, skuIds)) {
      await ctx.db.patch(open._id, { skuIds, requestedAt: Date.now() });
    }
    return { skuCount: skuIds.length };
  },
});
