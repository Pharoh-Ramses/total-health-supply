import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { beginItemRead, readItemRange, type ItemReadCursor } from "./qboBridge";

/** Hands off to a fresh action well before Convex's ten-minute action limit. */
const STEP_BUDGET_MS = 6 * 60_000;

const cursorV = v.union(
  v.null(),
  v.object({
    saveId: v.string(),
    orgId: v.string(),
    environment: v.union(v.literal("sandbox"), v.literal("production")),
    realmId: v.string(),
    page: v.number(),
    start: v.number(),
  }),
);

/**
 * Reads every QuickBooks item into a saved read. A complete read becomes the
 * current one, which the comparison page uses without calling Intuit.
 */
export const step = internalAction({
  args: { runId: v.string(), cursor: cursorV },
  handler: async (ctx, args) => {
    const fail = (message: string) =>
      ctx.runMutation(internal.syncs.finish, { source: "qbo", runId: args.runId, outcome: "failed", message });
    if ((await ctx.runQuery(internal.syncs.current, { source: "qbo", runId: args.runId })) === null) return;

    let cursor: ItemReadCursor;
    if (args.cursor === null) {
      const org = await ctx.runQuery(internal.qboConnection.connectedOrg, {});
      if (org.kind !== "one") {
        return void (await fail(
          org.kind === "none" ? "QuickBooks is not connected on this deployment." : "More than one org has a QuickBooks connection here.",
        ));
      }
      const begun = await beginItemRead(ctx, {
        orgId: org.orgId,
        environment: org.environment,
        realmId: org.realmId,
        companyName: org.companyName,
      });
      if (begun.kind === "failed") return void (await fail(begun.message));
      cursor = begun.cursor;
    } else {
      const save = await ctx.runQuery(internal.qboSaved.header, { saveId: args.cursor.saveId });
      if (save === null || save.status !== "open") return void (await fail("The saved QuickBooks read closed before it finished."));
      cursor = { ...args.cursor, saveId: save.saveId };
    }

    try {
      const handOffAt = Date.now() + STEP_BUDGET_MS;
      while (Date.now() < handOffAt) {
        const read = await readItemRange(ctx, cursor);
        if (read.kind === "failed") return void (await fail(read.message));
        const committed = await ctx.runMutation(internal.qboSaved.commit, {
          saveId: cursor.saveId,
          orgId: cursor.orgId,
          page: cursor.page,
          start: cursor.start,
          items: read.items,
          countAtEnd: read.countAtEnd,
        });
        if (committed.kind === "refused") {
          return void (await fail(`QuickBooks read stopped: ${committed.reason.replaceAll("_", " ")}.`));
        }
        const current = await ctx.runMutation(internal.syncs.progress, {
          source: "qbo",
          runId: args.runId,
          tally: { processed: read.items.length, created: 0, updated: 0 },
        });
        if (!current) return;
        if (read.countAtEnd !== null) {
          await ctx.runMutation(internal.syncs.finish, { source: "qbo", runId: args.runId, outcome: "ok" });
          return;
        }
        cursor = { ...cursor, page: cursor.page + 1, start: cursor.start + read.items.length };
      }
      await ctx.scheduler.runAfter(0, internal.qboSync.step, { runId: args.runId, cursor });
    } catch (error) {
      await fail(`The QuickBooks read stopped: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  },
});
