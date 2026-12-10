import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { assignOrderClient, clientRxHistory, refreshClient } from "./clients";
import { INTAKE_KINDS, intakeContact, parseIntake, type IntakeKind } from "./intakePayload";
import { licensesOf, MEMBERSHIP_DECLINED_RX_REASON, type LicenseReview } from "./lib/licenses";
import { syncListingsForSku } from "./lib/listings";
import { linesFromItems, writeOrderLines } from "./lib/orderLines";
import { loadOrderFacts } from "./lib/orderFlow";
import { countsAsSale } from "./lib/orderStatus";
import {
  ensureProductForSku,
  syncProduct,
  syncStorefrontProduct,
} from "./lib/products";
import { markInitialized, moveCounted, setIntakeNew } from "./lib/queues";
import { sameValue } from "./lib/sameValue";

const phaseV = v.union(
  v.literal("orders"),
  v.literal("tasks"),
  v.literal("checkouts"),
);
const PAGE = 100;

/**
 * Counts rows written before queue counting existed. Dry run by default: it
 * reports what it would set and writes nothing. It never sends to ShipStation
 * or QuickBooks and never changes stock. Run phases orders, tasks, checkouts
 * to completion, then `finishBackfill`. Running it on production needs approval.
 */
export const backfillQueues = internalMutation({
  args: {
    phase: phaseV,
    dryRun: v.optional(v.boolean()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const dryRun = args.dryRun ?? true;
    const tally: Record<string, number> = {};
    const note = (queue: string) => {
      tally[queue] = (tally[queue] ?? 0) + 1;
    };
    const paginationOpts = { numItems: PAGE, cursor: args.cursor ?? null };
    if (args.phase === "orders") {
      const page = await ctx.db
        .query("fulfillmentOrders")
        .paginate(paginationOpts);
      for (const order of page.page) {
        if (order.queue !== undefined) continue;
        const { view } = await loadOrderFacts(ctx, order);
        note(
          view.exception ? `${view.queue}:${view.exception.kind}` : view.queue,
        );
        if (dryRun) continue;
        await moveCounted(ctx, "order", undefined, view.queue);
        await ctx.db.patch(order._id, { queue: view.queue });
      }
      return {
        phase: args.phase,
        dryRun,
        tally,
        continueCursor: page.continueCursor,
        isDone: page.isDone,
      };
    }
    if (args.phase === "tasks") {
      const page = await ctx.db
        .query("procurementTasks")
        .paginate(paginationOpts);
      for (const task of page.page) {
        if (task.queue !== undefined) continue;
        note(task.status);
        if (dryRun) continue;
        await moveCounted(ctx, "task", undefined, task.status);
        await ctx.db.patch(task._id, { queue: task.status });
      }
      return {
        phase: args.phase,
        dryRun,
        tally,
        continueCursor: page.continueCursor,
        isDone: page.isDone,
      };
    }
    const page = await ctx.db
      .query("storefrontOrders")
      .paginate(paginationOpts);
    for (const order of page.page) {
      if (order.queue !== undefined) continue;
      const held =
        Boolean(order.squarePaymentId) &&
        order.status === "processing" &&
        !order.fulfillmentOrderId;
      note(held ? "held" : "accepted");
      if (dryRun) continue;
      const queue = held ? ("held" as const) : ("accepted" as const);
      await moveCounted(ctx, "checkout", undefined, queue);
      await ctx.db.patch(order._id, {
        queue,
        ...(held
          ? {
              fulfillmentHold: {
                reason: "legacy_missing_fulfillment",
                detail: "Paid before fulfillment was recorded with the order.",
                at: Date.now(),
              },
            }
          : {}),
      });
    }
    return {
      phase: args.phase,
      dryRun,
      tally,
      continueCursor: page.continueCursor,
      isDone: page.isDone,
    };
  },
});

export const finishBackfill = internalMutation({
  args: { dryRun: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    if (args.dryRun ?? true) return { initialized: false, dryRun: true };
    const missingOrder = await ctx.db
      .query("fulfillmentOrders")
      .withIndex("by_queue", (q) => q.eq("queue", undefined))
      .first();
    const missingTask = await ctx.db
      .query("procurementTasks")
      .withIndex("by_queue", (q) => q.eq("queue", undefined))
      .first();
    const missingCheckout = await ctx.db
      .query("storefrontOrders")
      .withIndex("by_queue", (q) => q.eq("queue", undefined))
      .first();
    if (missingOrder || missingTask || missingCheckout)
      return {
        initialized: false,
        dryRun: false,
        reason: "backfill_incomplete" as const,
      };
    await markInitialized(ctx);
    return { initialized: true, dryRun: false };
  },
});

/**
 * Writes line rows for storefront orders recorded before the lines table.
 * WooCommerce orders get theirs from the order sync. Dry run by default. A
 * repeat finds nothing to write. Follow `continueCursor` until `isDone`.
 */
export const backfillOrderLines = internalMutation({
  args: {
    dryRun: v.optional(v.boolean()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const dryRun = args.dryRun ?? true;
    const page = await ctx.db
      .query("storefrontOrders")
      .paginate({ numItems: PAGE, cursor: args.cursor ?? null });
    let orders = 0;
    let written = 0;
    for (const order of page.page) {
      if (order.wooCommerceId !== undefined) continue;
      orders += 1;
      if (dryRun) continue;
      if (await writeOrderLines(ctx, order, await linesFromItems(ctx, order))) written += 1;
    }
    return { dryRun, orders, written, continueCursor: page.continueCursor, isDone: page.isDone };
  },
});

const CLIENT_PAGE = 10;

/**
 * Derives clients from the WooCommerce orders already synced. Run phase
 * sales, then orders, then clients, each by following `continueCursor` until
 * `isDone`. Sales create and join clients, orders joins every other order to
 * a client that exists, and clients refreshes each client. Dry run by
 * default: it reports what it would do and writes nothing, so a dry sales
 * phase counts every order of a new company as a create. A repeat finds
 * nothing to write. Running it on production needs approval.
 */
export const backfillClients = internalMutation({
  args: {
    phase: v.union(v.literal("sales"), v.literal("orders"), v.literal("clients")),
    dryRun: v.optional(v.boolean()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const dryRun = args.dryRun ?? true;
    const cursor = args.cursor ?? null;
    if (args.phase === "clients") {
      const page = await ctx.db.query("clients").paginate({ numItems: CLIENT_PAGE, cursor });
      const tally = { clients: 0, client: 0, users: 0, prices: 0 };
      for (const client of page.page) {
        const changed = await refreshClient(ctx, client._id, !dryRun);
        tally.clients += 1;
        tally.client += changed.client;
        tally.users += changed.users;
        tally.prices += changed.prices;
      }
      return { phase: args.phase, dryRun, tally, continueCursor: page.continueCursor, isDone: page.isDone };
    }
    const page = await ctx.db
      .query("storefrontOrders")
      .withIndex("by_source_created", (q) => q.eq("source", "woocommerce"))
      .paginate({ numItems: PAGE, cursor });
    const tally = { none: 0, join: 0, create: 0, skipped: 0 };
    for (const order of page.page) {
      if (args.phase === "sales" && !countsAsSale(order.status)) {
        tally.skipped += 1;
        continue;
      }
      tally[(await assignOrderClient(ctx, order, !dryRun)).choice.kind] += 1;
    }
    return { phase: args.phase, dryRun, tally, continueCursor: page.continueCursor, isDone: page.isDone };
  },
});

/**
 * Writes `rxHistory` on clients refreshed before Rx history existed: the sale
 * orders holding a provider-only SKU. Touches no other field. Dry run by
 * default. Follow `continueCursor` until `isDone`. A repeat writes nothing.
 */
export const backfillRxHistory = internalMutation({
  args: {
    dryRun: v.optional(v.boolean()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const dryRun = args.dryRun ?? true;
    const page = await ctx.db.query("clients").paginate({ numItems: CLIENT_PAGE, cursor: args.cursor ?? null });
    const tally = { clients: 0, withRx: 0, changed: 0 };
    for (const client of page.page) {
      const rxHistory = await clientRxHistory(ctx, client._id);
      tally.clients += 1;
      if (rxHistory) tally.withRx += 1;
      if (sameValue(client.rxHistory, rxHistory)) continue;
      tally.changed += 1;
      if (!dryRun) await ctx.db.patch(client._id, { rxHistory });
    }
    return { dryRun, tally, continueCursor: page.continueCursor, isDone: page.isDone };
  },
});

/** A request a membership decline closed before closures carried their cause, marked with it. */
function markMembershipClosure<R extends { review: LicenseReview }>(record: R): R {
  const { review } = record;
  return review.status === "declined" && review.reason === MEMBERSHIP_DECLINED_RX_REASON && !review.cause
    ? { ...record, review: { ...review, cause: "membership" } }
    : record;
}

/**
 * Rewrites licenses stored before history kept whole records: each history
 * entry that holds a review alone becomes `{ review }`, and each closure the
 * membership decline wrote gets `cause: "membership"`. Writes only `licenses`
 * and deletes nothing. Dry run by default. Follow `continueCursor` until
 * `isDone`. A repeat writes nothing.
 */
export const upgradeLicenses = internalMutation({
  args: {
    dryRun: v.optional(v.boolean()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const dryRun = args.dryRun ?? true;
    const page = await ctx.db.query("clients").paginate({ numItems: CLIENT_PAGE, cursor: args.cursor ?? null });
    const tally = { clients: 0, changed: 0 };
    for (const client of page.page) {
      tally.clients += 1;
      if (!client.licenses) continue;
      const licenses = licensesOf(client).map((license) =>
        markMembershipClosure(license.history ? { ...license, history: license.history.map(markMembershipClosure) } : license),
      );
      if (sameValue(client.licenses, licenses)) continue;
      tally.changed += 1;
      if (!dryRun) await ctx.db.patch(client._id, { licenses });
    }
    return { dryRun, tally, continueCursor: page.continueCursor, isDone: page.isDone };
  },
});

const LISTING_PAGE = 50;

export async function scheduleStorefrontConvergence(
  ctx: MutationCtx,
  storefrontId: Id<"storefronts">,
): Promise<number> {
  const storefront = await ctx.db.get(storefrontId);
  if (!storefront) return 0;
  const generation = (storefront.convergenceGeneration ?? 0) + 1;
  await ctx.db.patch(storefrontId, {
    convergenceGeneration: generation,
    convergenceState: "running",
  });
  await ctx.scheduler.runAfter(0, internal.migrations.convergeListings, {
    storefrontId,
    generation,
  });
  return generation;
}

/**
 * Brings storefront listings to the derived offer and pricing rules with
 * `syncListingsForSku`, one page of SKUs per call, and schedules the next
 * page itself. When `storefrontId` and `generation` are given, stale runs
 * superseded by a newer generation exit cleanly without writing.
 */
export const convergeListings = internalMutation({
  args: {
    cursor: v.optional(v.string()),
    storefrontId: v.optional(v.id("storefronts")),
    generation: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    let storefronts: Doc<"storefronts">[];
    if (args.storefrontId !== undefined) {
      const target = await ctx.db.get(args.storefrontId);
      if (!target) {
        return { isDone: true, skus: 0, skipped: true as const };
      }
      if (
        args.generation !== undefined &&
        (target.convergenceGeneration ?? 0) !== args.generation
      ) {
        return { isDone: true, skus: 0, skipped: true as const };
      }
      storefronts = [target];
    } else {
      storefronts = await ctx.db.query("storefronts").take(64);
    }

    const clientsById = new Map<Id<"clients">, Doc<"clients">>();
    for (const storefront of storefronts) {
      if (clientsById.has(storefront.clientId)) continue;
      const client = await ctx.db.get(storefront.clientId);
      if (client) clientsById.set(client._id, client);
    }

    const thsInList = storefronts.find((s) => s.slug === "ths");
    const thsStorefrontId = thsInList
      ? thsInList._id
      : ((
          await ctx.db
            .query("storefronts")
            .withIndex("by_slug", (q) => q.eq("slug", "ths"))
            .unique()
        )?._id ?? null);

    const page = await ctx.db
      .query("skus")
      .paginate({ numItems: LISTING_PAGE, cursor: args.cursor ?? null });

    const touchedByStorefront = new Map<
      Id<"storefronts">,
      Set<Id<"products">>
    >();
    for (const sku of page.page) {
      const touchedStorefronts = await syncListingsForSku(ctx, sku._id, {
        storefronts,
        clientsById,
        thsStorefrontId,
        skipProductSync: true,
      });
      if (sku.productId && touchedStorefronts.length > 0) {
        for (const sfId of touchedStorefronts) {
          let productsForStorefront = touchedByStorefront.get(sfId);
          if (!productsForStorefront) {
            productsForStorefront = new Set();
            touchedByStorefront.set(sfId, productsForStorefront);
          }
          productsForStorefront.add(sku.productId);
        }
      }
    }

    const storefrontsById = new Map(storefronts.map((s) => [s._id, s]));
    for (const [sfId, productIds] of touchedByStorefront) {
      const storefront = storefrontsById.get(sfId);
      if (!storefront) continue;
      for (const productId of productIds) {
        await syncStorefrontProduct(ctx, storefront, productId);
      }
    }

    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.migrations.convergeListings, {
        cursor: page.continueCursor,
        ...(args.storefrontId !== undefined
          ? { storefrontId: args.storefrontId }
          : {}),
        ...(args.generation !== undefined
          ? { generation: args.generation }
          : {}),
      });
    } else if (args.storefrontId !== undefined) {
      const latest = await ctx.db.get(args.storefrontId);
      if (
        latest &&
        (args.generation === undefined ||
          (latest.convergenceGeneration ?? 0) === args.generation) &&
        latest.convergenceState !== "idle"
      ) {
        await ctx.db.patch(args.storefrontId, { convergenceState: "idle" });
      }
    }

    return { isDone: page.isDone, skus: page.page.length };
  },
});

const GROUP_PAGE = 25;

/**
 * Groups SKUs into parent `products`, populates `productCategories`, backfills
 * `productId`/`variantLabel` onto existing `storefrontListings`, and rolls up
 * `storefrontProducts` per storefront. Start with `{}`. Self-schedules until
 * done; a repeat run writes nothing. Running on production needs approval.
 */
export const groupProducts = internalMutation({
  args: { cursor: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("skus")
      .paginate({ numItems: GROUP_PAGE, cursor: args.cursor ?? null });

    const touchedProducts = new Set<Id<"products">>();
    const touchedStorefrontsByProduct = new Map<
      Id<"products">,
      Set<Id<"storefronts">>
    >();

    for (const sku of page.page) {
      const product = await ensureProductForSku(ctx, sku);
      const updatedSku = (await ctx.db.get(sku._id)) ?? sku;
      touchedProducts.add(product._id);

      const listings = await ctx.db
        .query("storefrontListings")
        .withIndex("by_sku", (q) => q.eq("skuId", sku._id))
        .take(64);
      for (const listing of listings) {
        const patch: Partial<Doc<"storefrontListings">> = {};
        if (listing.productId !== product._id) patch.productId = product._id;
        if (listing.variantLabel !== updatedSku.variantLabel) {
          patch.variantLabel = updatedSku.variantLabel;
        }
        if (Object.keys(patch).length > 0) {
          await ctx.db.patch(listing._id, patch);
        }
        let storefrontsForProduct = touchedStorefrontsByProduct.get(
          product._id,
        );
        if (!storefrontsForProduct) {
          storefrontsForProduct = new Set();
          touchedStorefrontsByProduct.set(product._id, storefrontsForProduct);
        }
        storefrontsForProduct.add(listing.storefrontId);
      }
    }

    const storefronts = await ctx.db.query("storefronts").take(64);
    for (const productId of touchedProducts) {
      await syncProduct(ctx, productId);
      const touchedStorefronts = touchedStorefrontsByProduct.get(productId);
      for (const storefront of storefronts) {
        const hadListingInPage = touchedStorefronts?.has(storefront._id) ?? false;
        if (!hadListingInPage) {
          const existingRollup = await ctx.db
            .query("storefrontProducts")
            .withIndex("by_storefront_product", (q) =>
              q.eq("storefrontId", storefront._id).eq("productId", productId),
            )
            .unique();
          if (!existingRollup) continue;
        }
        await syncStorefrontProduct(ctx, storefront, productId);
      }
    }

    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.migrations.groupProducts, {
        cursor: page.continueCursor,
      });
    }
    return {
      isDone: page.isDone,
      skus: page.page.length,
      products: touchedProducts.size,
    };
  },
});

/**
 * Sets `work: { stage: "new" }` and lowercased `email` on intake rows recorded
 * before workflow state existed, leaving `confirmation` absent on old rows.
 * Recomputes `intake:new:<kind>` counters once the final page finishes.
 * Dry run by default. Follow `continueCursor` until `isDone`. Idempotent.
 */
export const backfillIntake = internalMutation({
  args: {
    dryRun: v.optional(v.boolean()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const dryRun = args.dryRun ?? true;
    const page = await ctx.db
      .query("intakeRequests")
      .paginate({ numItems: PAGE, cursor: args.cursor ?? null });
    const tally = { scanned: 0, patchedWork: 0, patchedEmail: 0, corrupt: 0 };
    for (const row of page.page) {
      tally.scanned += 1;
      const patch: { work?: { stage: "new" }; email?: string } = {};
      if (row.work === undefined) {
        patch.work = { stage: "new" };
        tally.patchedWork += 1;
      }
      if (row.email === undefined) {
        let parsedBody: unknown;
        try {
          parsedBody = JSON.parse(row.canonical);
        } catch {
          parsedBody = null;
        }
        const parsed = parsedBody !== null ? parseIntake(parsedBody) : { ok: false as const };
        if (parsed.ok) {
          patch.email = intakeContact(parsed.intake).email.trim().toLowerCase();
          tally.patchedEmail += 1;
        } else {
          tally.corrupt += 1;
        }
      }
      if (!dryRun && (patch.work !== undefined || patch.email !== undefined)) {
        await ctx.db.patch(row._id, patch);
      }
    }
    let counts: Record<IntakeKind, number> | null = null;
    if (!dryRun && page.isDone) {
      counts = {
        contact: 0,
        quote: 0,
        individual: 0,
        credit_application: 0,
      };
      for (const kind of INTAKE_KINDS) {
        const rows = await ctx.db
          .query("intakeRequests")
          .withIndex("by_kind_stage_recorded", (q) =>
            q.eq("kind", kind).eq("work.stage", "new"),
          )
          .collect();
        counts[kind] = rows.length;
        await setIntakeNew(ctx, kind, rows.length);
      }
    }
    return {
      dryRun,
      tally,
      counts,
      continueCursor: page.continueCursor,
      isDone: page.isDone,
    };
  },
});
