import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import {
  INTAKE_RECENT_LIMIT,
  digestCanonical,
  intakeContact,
  intakeLabel,
  intakeMail,
  parseAttemptId,
  parseIntake,
  parseRateKey,
  type NoticeState,
  type StoredIntake,
} from "./intakePayload";

const terminalNotice = v.union(
  v.literal("accepted"),
  v.literal("rejected"),
  v.literal("unknown"),
);

export const accept = internalMutation({
  args: {
    attemptId: v.string(),
    canonical: v.string(),
    rateKey: v.string(),
    providerConfigured: v.boolean(),
    hourlyLimit: v.number(),
    capacity: v.number(),
    maxBuckets: v.number(),
    now: v.number(),
  },
  handler: async (ctx, args) => {
    const attemptId = parseAttemptId(args.attemptId);
    const rateKey = parseRateKey(args.rateKey);
    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(args.canonical);
    } catch {
      return { outcome: "invalid" as const };
    }
    const parsed = parseIntake(parsedBody);
    if (
      !attemptId ||
      !rateKey ||
      !parsed.ok ||
      parsed.canonical !== args.canonical ||
      !Number.isInteger(args.hourlyLimit) ||
      args.hourlyLimit < 1 ||
      !Number.isInteger(args.capacity) ||
      args.capacity < 1 ||
      !Number.isInteger(args.maxBuckets) ||
      args.maxBuckets < 1 ||
      !Number.isFinite(args.now)
    ) {
      return { outcome: "invalid" as const };
    }

    const digest = await digestCanonical(parsed.canonical);
    const existing = await ctx.db
      .query("intakeRequests")
      .withIndex("by_attempt", (q) => q.eq("attemptId", attemptId))
      .unique();
    if (existing) {
      if (existing.digest !== digest) return { outcome: "conflict" as const };
      return {
        outcome: "replay" as const,
        receiptId: existing._id,
        notice: existing.notice,
      };
    }

    const quota = await ctx.db
      .query("intakeQuota")
      .withIndex("by_key", (q) => q.eq("key", "total"))
      .unique();
    if ((quota?.count ?? 0) >= args.capacity) {
      return { outcome: "limited" as const };
    }

    const hour = Math.floor(args.now / 3_600_000);
    const bucket = await ctx.db
      .query("intakeBuckets")
      .withIndex("by_rate_key", (q) => q.eq("rateKey", rateKey))
      .unique();
    if (!bucket) {
      const buckets = await ctx.db.query("intakeBuckets").take(args.maxBuckets);
      if (buckets.length >= args.maxBuckets) {
        return { outcome: "limited" as const };
      }
    }
    const used = bucket && bucket.windowStart === hour ? bucket.count : 0;
    if (used >= args.hourlyLimit) return { outcome: "limited" as const };

    const storedNotice: NoticeState = args.providerConfigured ? "pending" : "unconfigured";
    const receiptId = await ctx.db.insert("intakeRequests", {
      attemptId,
      digest,
      canonical: parsed.canonical,
      kind: parsed.intake.kind,
      notice: storedNotice,
      recordedAt: args.now,
      rateKey,
      label: intakeLabel(parsed.intake),
    });
    if (quota) {
      await ctx.db.patch(quota._id, { count: quota.count + 1 });
    } else {
      await ctx.db.insert("intakeQuota", { key: "total", count: 1 });
    }
    if (bucket) {
      await ctx.db.patch(bucket._id, { windowStart: hour, count: used + 1 });
    } else {
      await ctx.db.insert("intakeBuckets", {
        rateKey,
        windowStart: hour,
        count: 1,
      });
    }
    if (storedNotice === "pending") {
      await ctx.scheduler.runAfter(0, internal.intake.notify, { id: receiptId });
    }
    return { outcome: "recorded" as const, receiptId, notice: storedNotice };
  },
});

export const claimSend = internalMutation({
  args: { id: v.id("intakeRequests") },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row || row.notice !== "pending") return { claimed: false as const };
    await ctx.db.patch(row._id, { notice: "sending" });
    return {
      claimed: true as const,
      canonical: row.canonical,
      receiptId: row._id,
    };
  },
});

export const recordNotice = internalMutation({
  args: {
    id: v.id("intakeRequests"),
    notice: terminalNotice,
    providerStatus: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row || row.notice !== "sending") return { updated: false as const };
    await ctx.db.patch(row._id, {
      notice: args.notice,
      ...(args.providerStatus !== undefined
        ? { providerStatus: args.providerStatus }
        : {}),
    });
    return { updated: true as const };
  },
});

export const notify = internalAction({
  args: { id: v.id("intakeRequests") },
  handler: async (ctx, args) => {
    const claim = await ctx.runMutation(internal.intake.claimSend, { id: args.id });
    if (!claim.claimed) return;
    const apiKey = process.env.SENDGRID_API_KEY?.trim();
    const to =
      process.env.CONTACT_EMAIL_TO?.trim() || "customercare@totalhealth.supply";
    const from = process.env.CONTACT_EMAIL_FROM?.trim() || to;
    if (!apiKey) {
      await ctx.runMutation(internal.intake.recordNotice, {
        id: args.id,
        notice: "unknown",
      });
      return;
    }
    let mail: { subject: string; text: string; replyTo: { email: string; name: string } };
    try {
      const parsed = parseIntake(JSON.parse(claim.canonical));
      if (!parsed.ok) throw new Error("stored intake is invalid");
      const contact = intakeContact(parsed.intake);
      mail = {
        ...intakeMail(parsed.intake, claim.receiptId),
        replyTo: { email: contact.email, name: contact.name },
      };
    } catch {
      await ctx.runMutation(internal.intake.recordNotice, {
        id: args.id,
        notice: "unknown",
      });
      return;
    }
    try {
      const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: to }] }],
          from: { email: from, name: "Total Health Supply" },
          reply_to: mail.replyTo,
          subject: mail.subject,
          content: [{ type: "text/plain", value: mail.text }],
        }),
        signal: AbortSignal.timeout(4_000),
      });
      if (response.status === 202) {
        await ctx.runMutation(internal.intake.recordNotice, {
          id: args.id,
          notice: "accepted",
          providerStatus: 202,
        });
        return;
      }
      await ctx.runMutation(internal.intake.recordNotice, {
        id: args.id,
        notice: "rejected",
        providerStatus: response.status,
      });
    } catch {
      await ctx.runMutation(internal.intake.recordNotice, {
        id: args.id,
        notice: "unknown",
      });
    }
  },
});

export const read = internalQuery({
  args: { receiptId: v.string() },
  handler: async (ctx, args): Promise<StoredIntake | null> => {
    // Convex document ids are lowercase. convex-test ids also include ";table".
    if (!/^[a-z0-9]+(?:;[A-Za-z0-9_]+)?$/.test(args.receiptId)) return null;
    try {
      const row = await ctx.db.get(args.receiptId as Id<"intakeRequests">);
      if (!row) return null;
      return storedIntake(row);
    } catch {
      return null;
    }
  },
});

export const listRecent = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("intakeRequests")
      .withIndex("by_recorded")
      .order("desc")
      .take(INTAKE_RECENT_LIMIT);
    return rows.map((row) => ({
      receiptId: row._id,
      kind: row.kind,
      recordedAt: row.recordedAt,
      notice: row.notice,
      label: row.label,
    }));
  },
});

function storedIntake(row: Doc<"intakeRequests">): StoredIntake | null {
  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(row.canonical);
  } catch {
    return null;
  }
  const parsed = parseIntake(parsedBody);
  if (!parsed.ok) return null;
  return {
    receiptId: row._id,
    intake: parsed.intake,
    notice: row.notice,
    providerStatus: row.providerStatus ?? null,
    recordedAt: row.recordedAt,
  };
}
