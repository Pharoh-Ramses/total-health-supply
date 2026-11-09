import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { READ_TTL_MS, qboEnvironmentV, qboItemV, type QboItem } from "./lib/qbo/protocol";
import { SAVE_GRACE_MS, SAVE_KEPT, saveRefusalV, saveStatusV, type SaveRefusal } from "./lib/qbo/saved";

const SWEEP_SAVES = 5;
const SWEEP_ITEMS = 500;
const ID_CHUNK = 4_000;

const saveHeaderV = v.object({
  saveId: v.id("qboSaves"),
  orgId: v.string(),
  environment: qboEnvironmentV,
  realmId: v.string(),
  companyName: v.union(v.string(), v.null()),
  status: saveStatusV,
  finishedAt: v.union(v.number(), v.null()),
  itemCount: v.number(),
  pageCount: v.number(),
  nextStart: v.number(),
});

const commitResultV = v.union(
  v.object({ kind: v.literal("committed") }),
  v.object({ kind: v.literal("replay") }),
  v.object({ kind: v.literal("refused"), reason: saveRefusalV }),
);

export const begin = internalMutation({
  args: {
    orgId: v.string(),
    environment: qboEnvironmentV,
    realmId: v.string(),
    companyName: v.union(v.string(), v.null()),
    countAtStart: v.number(),
    startedAt: v.number(),
    expiresAt: v.number(),
  },
  returns: v.id("qboSaves"),
  handler: async (ctx, args) => {
    const retainUntil = args.expiresAt + SAVE_GRACE_MS;
    const saveId = await ctx.db.insert("qboSaves", {
      ...args,
      status: "open",
      finishedAt: null,
      retainUntil,
      itemCount: 0,
      pageCount: 0,
      nextStart: 1,
    });
    await ctx.scheduler.runAt(retainUntil + 1, internal.qboSaved.sweep, {});
    return saveId;
  },
});

export const header = internalQuery({
  args: { saveId: v.string() },
  returns: v.union(saveHeaderV, v.null()),
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("qboSaves", args.saveId);
    const save = id === null ? null : await ctx.db.get(id);
    return save === null ? null : headerOf(save);
  },
});

export const current = internalQuery({
  args: { orgId: v.string(), environment: qboEnvironmentV, realmId: v.string() },
  returns: v.union(saveHeaderV, v.null()),
  handler: async (ctx, args) => {
    const save = await ctx.db
      .query("qboSaves")
      .withIndex("by_key_status", (q) =>
        q.eq("orgId", args.orgId).eq("environment", args.environment).eq("realmId", args.realmId).eq("status", "current"),
      )
      .first();
    return save === null ? null : headerOf(save);
  },
});

export const page = internalQuery({
  args: { saveId: v.id("qboSaves"), page: v.number() },
  returns: v.array(qboItemV),
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("qboSavedItems")
      .withIndex("by_save_page_position", (q) => q.eq("saveId", args.saveId).eq("page", args.page))
      .collect();
    return rows.map(itemOf);
  },
});

export const commit = internalMutation({
  args: {
    saveId: v.id("qboSaves"),
    orgId: v.string(),
    page: v.number(),
    start: v.number(),
    items: v.array(qboItemV),
    countAtEnd: v.union(v.number(), v.null()),
  },
  returns: commitResultV,
  handler: async (ctx, args) => {
    const save = await ctx.db.get(args.saveId);
    const now = Date.now();
    if (save === null || save.orgId !== args.orgId) return refused("closed");
    if (save.status === "failed") return refused("closed");
    if (args.page < save.pageCount) return { kind: "replay" as const };
    if (save.status !== "open" || now >= save.expiresAt) return refused("closed");
    if (args.page !== save.pageCount || args.start !== save.nextStart) return refused("out_of_order");

    const chunks = await ctx.db
      .query("qboSaveIdChunks")
      .withIndex("by_save_ordinal", (q) => q.eq("saveId", save._id))
      .collect();
    const seen = new Set(chunks.flatMap((chunk) => chunk.ids));
    for (const item of args.items) {
      if (seen.has(item.id)) return fail(ctx, save._id, now, "duplicate_id");
      seen.add(item.id);
    }
    await appendIds(ctx, save._id, chunks.at(-1) ?? null, args.items.map((item) => item.id));
    for (const [position, item] of args.items.entries()) {
      await ctx.db.insert("qboSavedItems", { saveId: save._id, page: args.page, position, ...item });
    }
    const progress = {
      itemCount: save.itemCount + args.items.length,
      pageCount: save.pageCount + 1,
      nextStart: save.nextStart + args.items.length,
    };
    await ctx.db.patch(save._id, progress);
    if (args.countAtEnd === null) return { kind: "committed" as const };
    if (progress.itemCount !== args.countAtEnd) return fail(ctx, save._id, now, "count_mismatch");

    const replaced = await ctx.db
      .query("qboSaves")
      .withIndex("by_key_status", (q) =>
        q.eq("orgId", save.orgId).eq("environment", save.environment).eq("realmId", save.realmId).eq("status", "current"),
      )
      .collect();
    const retainUntil = now + READ_TTL_MS + SAVE_GRACE_MS;
    for (const previous of replaced) await ctx.db.patch(previous._id, { status: "retained", retainUntil });
    if (replaced.length > 0) await ctx.scheduler.runAt(retainUntil + 1, internal.qboSaved.sweep, {});
    await ctx.db.patch(save._id, { status: "current", finishedAt: now, retainUntil: SAVE_KEPT });
    return { kind: "committed" as const };
  },
});

export const sweep = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const due = await ctx.db
      .query("qboSaves")
      .withIndex("by_retain", (q) => q.lt("retainUntil", Date.now()))
      .take(SWEEP_SAVES);
    let more = due.length === SWEEP_SAVES;
    for (const save of due) {
      const items = await ctx.db
        .query("qboSavedItems")
        .withIndex("by_save_page_position", (q) => q.eq("saveId", save._id))
        .take(SWEEP_ITEMS);
      for (const item of items) await ctx.db.delete(item._id);
      if (items.length === SWEEP_ITEMS) {
        more = true;
        continue;
      }
      const chunks = await ctx.db
        .query("qboSaveIdChunks")
        .withIndex("by_save_ordinal", (q) => q.eq("saveId", save._id))
        .collect();
      for (const chunk of chunks) await ctx.db.delete(chunk._id);
      await ctx.db.delete(save._id);
    }
    if (more) await ctx.scheduler.runAfter(0, internal.qboSaved.sweep, {});
    return null;
  },
});

async function appendIds(
  ctx: MutationCtx,
  saveId: Id<"qboSaves">,
  last: Doc<"qboSaveIdChunks"> | null,
  ids: string[],
) {
  let offset = 0;
  if (last !== null && last.ids.length < ID_CHUNK) {
    offset = ID_CHUNK - last.ids.length;
    await ctx.db.patch(last._id, { ids: [...last.ids, ...ids.slice(0, offset)] });
  }
  for (let ordinal = (last?.ordinal ?? -1) + 1; offset < ids.length; ordinal += 1, offset += ID_CHUNK) {
    await ctx.db.insert("qboSaveIdChunks", { saveId, ordinal, ids: ids.slice(offset, offset + ID_CHUNK) });
  }
}

function headerOf(save: Doc<"qboSaves">) {
  return {
    saveId: save._id,
    orgId: save.orgId,
    environment: save.environment,
    realmId: save.realmId,
    companyName: save.companyName,
    status: save.status,
    finishedAt: save.finishedAt,
    itemCount: save.itemCount,
    pageCount: save.pageCount,
    nextStart: save.nextStart,
  };
}

function itemOf(row: Doc<"qboSavedItems">): QboItem {
  return {
    id: row.id,
    name: row.name,
    fullName: row.fullName,
    sku: row.sku,
    type: row.type,
    active: row.active,
    trackQtyOnHand: row.trackQtyOnHand,
    qtyOnHand: row.qtyOnHand,
  };
}

function refused(reason: SaveRefusal) {
  return { kind: "refused" as const, reason };
}

async function fail(ctx: MutationCtx, saveId: Id<"qboSaves">, now: number, reason: SaveRefusal) {
  const retainUntil = now + SAVE_GRACE_MS;
  await ctx.db.patch(saveId, { status: "failed", retainUntil });
  await ctx.scheduler.runAt(retainUntil + 1, internal.qboSaved.sweep, {});
  return refused(reason);
}
