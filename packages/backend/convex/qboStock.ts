import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalAction,
  internalMutation,
  type MutationCtx,
} from "./_generated/server";
import { staffQuery } from "./lib/access";
import { actorV, refuse, requireNote } from "./lib/command";
import { postingPolicy, setStockJobState, targetOf } from "./lib/qboJobs";
import type { ConnectionSnapshot } from "./lib/qbo/model";
import { qboEnvironmentV, type QboEnvironment } from "./lib/qbo/protocol";
import {
  QBO_RETRY_DELAY_MS,
  QBO_STOCK_LEASE_MS,
  afterAmbiguous,
  docNumberFor,
  inventoryAdjustmentBody,
  postOutcomeV,
  qboPolicyChoiceV,
  requestIdFor,
} from "./lib/qboStock";
import { moveCounted } from "./lib/queues";
import { postStockAdjustment } from "./qboBridge";

const claimV = v.union(
  v.object({ kind: v.literal("skip"), reason: v.string() }),
  v.object({
    kind: v.literal("send"),
    attempt: v.number(),
    orgId: v.string(),
    environment: qboEnvironmentV,
    realmId: v.string(),
    requestId: v.string(),
    body: v.string(),
  }),
);

function txnDate(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}

/**
 * Takes one attempt. The first send freezes item mapping, body, and request id;
 * every later attempt sends those same bytes under the same request id.
 */
export const claim = internalMutation({
  args: { jobId: v.id("qboStockJobs") },
  returns: claimV,
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (!job) return { kind: "skip" as const, reason: "missing" };
    const now = Date.now();
    const state = job.state;
    const runnable =
      (state.kind === "queued" && state.notBefore <= now) ||
      state.kind === "unknown" ||
      (state.kind === "sending" && state.leaseUntil <= now);
    if (!runnable) return { kind: "skip" as const, reason: state.kind };
    if (job.frozen && job.attempts > 0) {
      const next = afterAmbiguous({
        attempt: job.attempts,
        firstSentAt: job.frozen.firstSentAt,
        now,
      });
      if (next.kind === "review") {
        await setStockJobState(ctx, job, {
          kind: "review",
          why: next.why,
          at: now,
        });
        return { kind: "skip" as const, reason: "review" };
      }
    }
    const target = job.target;
    if (!target) {
      await setStockJobState(ctx, job, {
        kind: "blocked",
        reason: "posting_unconfigured",
      });
      return { kind: "skip" as const, reason: "posting_unconfigured" };
    }
    let frozen = job.frozen;
    if (!frozen) {
      const mapped: Array<{ itemId: string; qtyDiff: number }> = [];
      const unmapped: string[] = [];
      for (const line of job.lines) {
        const sku = await ctx.db.get(line.skuId);
        const company = sku?.qboItemCompany;
        if (
          sku?.qboItemId &&
          company?.orgId === target.orgId &&
          company.realmId === target.realmId &&
          company.environment === target.environment
        )
          mapped.push({ itemId: sku.qboItemId, qtyDiff: line.qtyDiff });
        else unmapped.push(sku?.sku ?? String(line.skuId));
      }
      if (unmapped.length > 0) {
        await setStockJobState(ctx, job, {
          kind: "blocked",
          reason: "item_unmapped",
          detail: unmapped.join(", ").slice(0, 300),
        });
        return { kind: "skip" as const, reason: "item_unmapped" };
      }
      const docNumber = docNumberFor(job._id);
      frozen = {
        requestId: requestIdFor(job._id, job.resends ?? 0),
        docNumber,
        body: inventoryAdjustmentBody({
          adjustAccountId: target.adjustAccountId,
          txnDate: txnDate(job.createdAt),
          docNumber,
          note: job.note,
          lines: mapped,
        }),
        firstSentAt: now,
      };
    }
    const attempt = job.attempts + 1;
    await setStockJobState(
      ctx,
      job,
      { kind: "sending", attempt, leaseUntil: now + QBO_STOCK_LEASE_MS },
      { attempts: attempt, frozen },
    );
    return {
      kind: "send" as const,
      attempt,
      orgId: target.orgId,
      environment: target.environment,
      realmId: target.realmId,
      requestId: frozen.requestId,
      body: frozen.body,
    };
  },
});

export const settle = internalMutation({
  args: {
    jobId: v.id("qboStockJobs"),
    attempt: v.number(),
    outcome: postOutcomeV,
  },
  returns: v.union(v.literal("stale"), v.literal("settled")),
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (
      !job ||
      job.state.kind !== "sending" ||
      job.state.attempt !== args.attempt
    )
      return "stale" as const;
    const now = Date.now();
    const outcome = args.outcome;
    switch (outcome.kind) {
      case "posted":
        await setStockJobState(ctx, job, {
          kind: "posted",
          qboTxnId: outcome.qboTxnId,
          at: now,
        });
        break;
      case "rejected":
        await setStockJobState(ctx, job, {
          kind: "rejected",
          fault: outcome.fault.slice(0, 500),
          at: now,
        });
        break;
      case "ambiguous": {
        const next = afterAmbiguous({
          attempt: args.attempt,
          firstSentAt: job.frozen?.firstSentAt ?? now,
          now,
        });
        if (next.kind === "review") {
          await setStockJobState(ctx, job, {
            kind: "review",
            why: next.why,
            at: now,
          });
        } else {
          await setStockJobState(ctx, job, {
            kind: "unknown",
            attempt: args.attempt,
            since: now,
            message: outcome.message,
          });
          await ctx.scheduler.runAfter(
            QBO_RETRY_DELAY_MS,
            internal.qboStock.deliver,
            { jobId: job._id },
          );
        }
        break;
      }
      case "deferred":
        await setStockJobState(
          ctx,
          job,
          { kind: "queued", notBefore: now + QBO_RETRY_DELAY_MS },
          { attempts: args.attempt - 1 },
        );
        await ctx.scheduler.runAfter(
          QBO_RETRY_DELAY_MS,
          internal.qboStock.deliver,
          { jobId: job._id },
        );
        break;
      case "not_connected":
        await setStockJobState(
          ctx,
          job,
          { kind: "blocked", reason: "not_connected" },
          { attempts: args.attempt - 1 },
        );
        break;
      case "company_changed":
        await setStockJobState(
          ctx,
          job,
          { kind: "blocked", reason: "company_changed" },
          { attempts: args.attempt - 1 },
        );
        break;
    }
    return "settled" as const;
  },
});

export const deliver = internalAction({
  args: { jobId: v.id("qboStockJobs") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const claimed = await ctx.runMutation(internal.qboStock.claim, {
      jobId: args.jobId,
    });
    if (claimed.kind === "skip") return null;
    const outcome = await postStockAdjustment(ctx, claimed);
    await ctx.runMutation(internal.qboStock.settle, {
      jobId: args.jobId,
      attempt: claimed.attempt,
      outcome,
    });
    return null;
  },
});

export const sweep = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const now = Date.now();
    let scheduled = 0;
    for (const kind of ["sending", "queued"] as const) {
      const jobs = await ctx.db
        .query("qboStockJobs")
        .withIndex("by_state", (q) => q.eq("state.kind", kind))
        .take(50);
      for (const job of jobs) {
        const due =
          (job.state.kind === "sending" && job.state.leaseUntil <= now) ||
          (job.state.kind === "queued" && job.state.notBefore <= now);
        if (!due) continue;
        await ctx.scheduler.runAfter(0, internal.qboStock.deliver, {
          jobId: job._id,
        });
        scheduled += 1;
      }
    }
    return scheduled;
  },
});

/**
 * Records which company and adjustment account receive warehouse quantity
 * changes, and which change kinds post. Blocked jobs stay blocked until staff
 * release them, so configuring never posts history by surprise.
 */
export const configurePolicy = internalMutation({
  args: {
    actor: actorV,
    adjustAccountId: v.string(),
    adjustAccountName: v.optional(v.string()),
    receipt: qboPolicyChoiceV,
    manual: qboPolicyChoiceV,
    dispatch: qboPolicyChoiceV,
  },
  handler: async (
    ctx,
    args,
  ): Promise<{
    kind: "configured";
    environment: QboEnvironment;
    realmId: string;
  }> => {
    const adjustAccountId = args.adjustAccountId.trim();
    if (!/^\d{1,20}$/.test(adjustAccountId))
      refuse(
        "invalid_account",
        "Enter the QuickBooks account id (digits only) for inventory adjustments.",
      );
    const connection: ConnectionSnapshot | null = await ctx.runQuery(
      internal.qboConnection.snapshot,
      { orgId: args.actor.orgId },
    );
    if (!connection)
      refuse(
        "not_connected",
        "Connect QuickBooks before choosing a posting policy.",
      );
    const fields = {
      key: "default" as const,
      orgId: args.actor.orgId,
      environment: connection.environment,
      realmId: connection.realmId,
      adjustAccountId,
      ...(args.adjustAccountName?.trim()
        ? { adjustAccountName: args.adjustAccountName.trim().slice(0, 100) }
        : {}),
      receipt: args.receipt,
      manual: args.manual,
      dispatch: args.dispatch,
      configuredBy: args.actor.userId,
      configuredAt: Date.now(),
    };
    const existing = await postingPolicy(ctx);
    if (existing) await ctx.db.replace(existing._id, fields);
    else await ctx.db.insert("qboPostingPolicy", fields);
    return {
      kind: "configured",
      environment: connection.environment,
      realmId: connection.realmId,
    };
  },
});

async function release(
  ctx: MutationCtx,
  job: Doc<"qboStockJobs">,
  policy: Doc<"qboPostingPolicy"> | null,
) {
  if (job.state.kind !== "blocked") return "skipped" as const;
  if (!policy) return "skipped" as const;
  if (policy[job.source.kind] === "skip" && !job.frozen) {
    await moveCounted(ctx, "qbo", "blocked", undefined);
    await ctx.db.delete(job._id);
    return "dropped" as const;
  }
  const target = targetOf(policy);
  const sameCompany =
    job.target?.realmId === target.realmId &&
    job.target.environment === target.environment;
  if (job.frozen && !sameCompany) return "skipped" as const;
  await setStockJobState(
    ctx,
    job,
    { kind: "queued", notBefore: Date.now() },
    { target: job.frozen ? job.target : target },
  );
  await ctx.scheduler.runAfter(0, internal.qboStock.deliver, {
    jobId: job._id,
  });
  return "released" as const;
}

export const releaseBlocked = internalMutation({
  args: { actor: actorV, jobId: v.optional(v.id("qboStockJobs")) },
  handler: async (ctx, args) => {
    const policy = await postingPolicy(ctx);
    if (!policy)
      refuse(
        "posting_unconfigured",
        "Choose a QuickBooks posting policy first.",
      );
    const jobs: Array<Doc<"qboStockJobs"> | null> = args.jobId
      ? [await ctx.db.get(args.jobId)]
      : await ctx.db
          .query("qboStockJobs")
          .withIndex("by_state", (q) => q.eq("state.kind", "blocked"))
          .take(50);
    const counts = { released: 0, dropped: 0, skipped: 0 };
    for (const job of jobs) {
      if (!job) continue;
      counts[await release(ctx, job, policy)] += 1;
    }
    return { kind: "released" as const, ...counts };
  },
});

/**
 * Staff answer for a job QuickBooks never answered clearly, after searching
 * QuickBooks for its DocNumber. Only this path mints a fresh request id.
 */
export const resolveJob = internalMutation({
  args: {
    actor: actorV,
    jobId: v.id("qboStockJobs"),
    resolution: v.union(
      v.object({ kind: v.literal("found"), qboTxnId: v.string() }),
      v.object({ kind: v.literal("resend") }),
      v.object({ kind: v.literal("abandon"), note: v.string() }),
    ),
  },
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (!job) refuse("not_found", "QuickBooks job not found.");
    const state = job.state.kind;
    const resolution = args.resolution;
    if (resolution.kind === "found") {
      if (state !== "review" && state !== "unknown")
        refuse("not_in_review", "Only an unanswered job can be marked found.");
      const qboTxnId = resolution.qboTxnId.trim();
      if (!/^\d{1,20}$/.test(qboTxnId))
        refuse(
          "invalid_txn",
          "Enter the QuickBooks transaction id (digits only).",
        );
      await setStockJobState(ctx, job, {
        kind: "posted",
        qboTxnId,
        at: Date.now(),
      });
      return { kind: "posted" as const };
    }
    if (resolution.kind === "resend") {
      if (state !== "review" && state !== "rejected")
        refuse(
          "not_resendable",
          "Only a job in review or rejected can be resent.",
        );
      const policy = await postingPolicy(ctx);
      if (!policy)
        refuse(
          "posting_unconfigured",
          "Choose a QuickBooks posting policy first.",
        );
      await setStockJobState(
        ctx,
        job,
        { kind: "queued", notBefore: Date.now() },
        { frozen: undefined, target: targetOf(policy), attempts: 0 },
      );
      await ctx.db.patch(job._id, { resends: (job.resends ?? 0) + 1 });
      await ctx.scheduler.runAfter(0, internal.qboStock.deliver, {
        jobId: job._id,
      });
      return { kind: "queued" as const };
    }
    if (state === "posted" || state === "sending")
      refuse("not_abandonable", "This job is posted or sending.");
    const note = requireNote(resolution.note, "Abandoning a QuickBooks job");
    await setStockJobState(ctx, job, {
      kind: "rejected",
      fault: `Abandoned by staff: ${note}`,
      at: Date.now(),
    });
    return { kind: "abandoned" as const };
  },
});

export const jobsPage = staffQuery({
  args: {
    state: v.optional(
      v.union(
        v.literal("blocked"),
        v.literal("queued"),
        v.literal("sending"),
        v.literal("unknown"),
        v.literal("posted"),
        v.literal("rejected"),
        v.literal("review"),
      ),
    ),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const page = args.state
      ? await ctx.db
          .query("qboStockJobs")
          .withIndex("by_state", (q) => q.eq("state.kind", args.state!))
          .order("desc")
          .paginate(args.paginationOpts)
      : await ctx.db
          .query("qboStockJobs")
          .order("desc")
          .paginate(args.paginationOpts);
    const rows = await Promise.all(
      page.page.map(async (job) => ({
        _id: job._id,
        createdAt: job.createdAt,
        source: job.source,
        note: job.note,
        state: job.state,
        attempts: job.attempts,
        requestId: job.frozen?.requestId ?? null,
        docNumber: job.frozen?.docNumber ?? null,
        target: job.target
          ? { environment: job.target.environment, realmId: job.target.realmId }
          : null,
        lines: await Promise.all(
          job.lines.map(async (line) => {
            const sku = await ctx.db.get(line.skuId);
            return {
              skuId: line.skuId as Id<"skus">,
              sku: sku?.sku ?? "unknown",
              qboItemId: sku?.qboItemId ?? null,
              qtyDiff: line.qtyDiff,
            };
          }),
        ),
      })),
    );
    return { ...page, page: rows };
  },
});

export const policy = staffQuery({
  args: {},
  handler: async (ctx) => {
    const row = await postingPolicy(ctx);
    if (!row) return null;
    return {
      environment: row.environment,
      realmId: row.realmId,
      adjustAccountId: row.adjustAccountId,
      adjustAccountName: row.adjustAccountName ?? null,
      receipt: row.receipt,
      manual: row.manual,
      dispatch: row.dispatch,
      configuredBy: row.configuredBy,
      configuredAt: row.configuredAt,
    };
  },
});
