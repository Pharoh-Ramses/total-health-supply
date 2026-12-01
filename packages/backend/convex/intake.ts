import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalAction,
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "./_generated/server";
import {
  INTAKE_RECENT_LIMIT,
  confirmationMail,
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
import { actorV, refuse } from "./lib/command";
import {
  INTAKE_CONFIRMATION_COOLDOWN_MS,
  INTAKE_CREDIT_LIMIT_MAX_CENTS,
  INTAKE_DECLINE_REASON_MAX,
  INTAKE_NOTE_MAX,
  INTAKE_SETTINGS_MAX_RECIPIENTS,
  fallbackIntakeRecipient,
  intakeOutcomeInputV,
  isOutcomeAllowed,
  normalizeReceiptId,
  workOf,
  type ConfirmationState,
  type IntakeEntry,
  type IntakeOutcome,
  type IntakeOutcomeInput,
  type IntakeWork,
} from "./lib/intakeWork";
import { bumpIntakeNew } from "./lib/queues";
import { sameValue } from "./lib/sameValue";
import { sendSendGridMail } from "./lib/sendgrid";
import { intakeKind } from "./schema";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_LIMIT = 254;

const terminalNotice = v.union(
  v.literal("accepted"),
  v.literal("rejected"),
  v.literal("unknown"),
);

const terminalConfirmation = v.union(
  v.literal("sent"),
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

    const email = intakeContact(parsed.intake).email.trim().toLowerCase();
    const storedNotice: NoticeState = args.providerConfigured
      ? "pending"
      : "unconfigured";

    let confirmation: ConfirmationState = "skipped";
    if (args.providerConfigured) {
      const settings = await ctx.db
        .query("intakeSettings")
        .withIndex("by_kind", (q) => q.eq("kind", parsed.intake.kind))
        .unique();
      const confirmEnabled = settings ? settings.confirm : true;
      if (confirmEnabled) {
        const cutoff = args.now - INTAKE_CONFIRMATION_COOLDOWN_MS;
        const recent = await ctx.db
          .query("intakeRequests")
          .withIndex("by_email", (q) =>
            q
              .eq("email", email)
              .gt("recordedAt", cutoff)
              .lte("recordedAt", args.now),
          )
          .collect();
        const recentlySent = recent.some(
          (row) =>
            row.confirmation === "sent" ||
            row.confirmation === "sending" ||
            row.confirmation === "pending",
        );
        if (!recentlySent) confirmation = "pending";
      }
    }

    const receiptId = await ctx.db.insert("intakeRequests", {
      attemptId,
      digest,
      canonical: parsed.canonical,
      kind: parsed.intake.kind,
      notice: storedNotice,
      recordedAt: args.now,
      rateKey,
      label: intakeLabel(parsed.intake),
      work: { stage: "new" },
      email,
      confirmation,
    });
    await bumpIntakeNew(ctx, parsed.intake.kind, 1);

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
    if (confirmation === "pending") {
      await ctx.scheduler.runAfter(0, internal.intake.sendConfirmation, {
        id: receiptId,
      });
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
    const settings = await ctx.db
      .query("intakeSettings")
      .withIndex("by_kind", (q) => q.eq("kind", row.kind))
      .unique();
    return {
      claimed: true as const,
      canonical: row.canonical,
      receiptId: row._id,
      recipients: settings?.recipients ?? null,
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
    const claim = await ctx.runMutation(internal.intake.claimSend, {
      id: args.id,
    });
    if (!claim.claimed) return;
    const apiKey = process.env.SENDGRID_API_KEY?.trim();
    const fallback = fallbackIntakeRecipient();
    const to =
      claim.recipients && claim.recipients.length > 0
        ? claim.recipients
        : [fallback];
    const from = process.env.CONTACT_EMAIL_FROM?.trim() || fallback;
    if (!apiKey) {
      await ctx.runMutation(internal.intake.recordNotice, {
        id: args.id,
        notice: "unknown",
      });
      return;
    }
    let mail: {
      subject: string;
      text: string;
      replyTo: { email: string; name: string };
    };
    try {
      const parsed = parseIntake(JSON.parse(claim.canonical));
      if (!parsed.ok) throw new Error("stored intake is invalid");
      const contact = intakeContact(parsed.intake);
      mail = {
        ...intakeMail(parsed.intake, claim.receiptId, {
          wmsUrl: process.env.WMS_URL,
        }),
        replyTo: { email: contact.email, name: contact.name },
      };
    } catch {
      await ctx.runMutation(internal.intake.recordNotice, {
        id: args.id,
        notice: "unknown",
      });
      return;
    }
    const result = await sendSendGridMail({
      apiKey,
      to,
      from,
      replyTo: mail.replyTo,
      subject: mail.subject,
      text: mail.text,
    });
    if (result.kind === "accepted") {
      await ctx.runMutation(internal.intake.recordNotice, {
        id: args.id,
        notice: "accepted",
        providerStatus: result.status,
      });
      return;
    }
    if (result.kind === "rejected") {
      await ctx.runMutation(internal.intake.recordNotice, {
        id: args.id,
        notice: "rejected",
        providerStatus: result.status,
      });
      return;
    }
    await ctx.runMutation(internal.intake.recordNotice, {
      id: args.id,
      notice: "unknown",
    });
  },
});

export const claimConfirmation = internalMutation({
  args: { id: v.id("intakeRequests") },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row || row.confirmation !== "pending") {
      return { claimed: false as const };
    }
    let email = row.email ?? null;
    if (!email) {
      try {
        const parsed = parseIntake(JSON.parse(row.canonical));
        if (parsed.ok) {
          email = intakeContact(parsed.intake).email.trim().toLowerCase();
        }
      } catch {
        email = null;
      }
    }
    if (!email) {
      await ctx.db.patch(row._id, { confirmation: "unknown" });
      return { claimed: false as const };
    }
    await ctx.db.patch(row._id, { confirmation: "sending" });
    const settings = await ctx.db
      .query("intakeSettings")
      .withIndex("by_kind", (q) => q.eq("kind", row.kind))
      .unique();
    return {
      claimed: true as const,
      receiptId: row._id,
      kind: row.kind,
      recordedAt: row.recordedAt,
      email,
      replyTo: settings?.recipients[0] ?? null,
    };
  },
});

export const recordConfirmation = internalMutation({
  args: {
    id: v.id("intakeRequests"),
    confirmation: terminalConfirmation,
  },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row || row.confirmation !== "sending") {
      return { updated: false as const };
    }
    await ctx.db.patch(row._id, { confirmation: args.confirmation });
    return { updated: true as const };
  },
});

export const sendConfirmation = internalAction({
  args: { id: v.id("intakeRequests") },
  handler: async (ctx, args) => {
    const claim = await ctx.runMutation(internal.intake.claimConfirmation, {
      id: args.id,
    });
    if (!claim.claimed) return;
    const apiKey = process.env.SENDGRID_API_KEY?.trim();
    if (!apiKey) {
      await ctx.runMutation(internal.intake.recordConfirmation, {
        id: args.id,
        confirmation: "unknown",
      });
      return;
    }
    const fallback = fallbackIntakeRecipient();
    const from = process.env.CONTACT_EMAIL_FROM?.trim() || fallback;
    const replyTo = claim.replyTo ?? fallback;
    const mail = confirmationMail(claim.kind, claim.receiptId, claim.recordedAt);
    const result = await sendSendGridMail({
      apiKey,
      to: [claim.email],
      from,
      replyTo: { email: replyTo },
      subject: mail.subject,
      text: mail.text,
    });
    const confirmation =
      result.kind === "accepted"
        ? "sent"
        : result.kind === "rejected"
          ? "rejected"
          : "unknown";
    await ctx.runMutation(internal.intake.recordConfirmation, {
      id: args.id,
      confirmation,
    });
  },
});

export const take = internalMutation({
  args: {
    actor: actorV,
    receiptId: v.string(),
  },
  handler: async (ctx, args) => {
    const row = await requireSubmission(ctx, args.receiptId);
    const current = workOf(row);
    if (current.stage === "closed") {
      refuse("closed", "Closed submissions must be reopened before taking.");
    }
    if (current.stage === "open" && current.owner === args.actor.userId) {
      return { receiptId: row._id, work: current };
    }
    const now = Date.now();
    const nextWork: IntakeWork = {
      stage: "open",
      owner: args.actor.userId,
      since: now,
    };
    await ctx.db.patch(row._id, { work: nextWork });
    if (row.work?.stage === "new") {
      await bumpIntakeNew(ctx, row.kind, -1);
    }
    const entry: IntakeEntry =
      current.stage === "open"
        ? { kind: "taken", from: current.owner }
        : { kind: "taken" };
    await ctx.db.insert("intakeEvents", {
      receiptId: row._id,
      at: now,
      by: args.actor.userId,
      entry,
    });
    return { receiptId: row._id, work: nextWork };
  },
});

export const note = internalMutation({
  args: {
    actor: actorV,
    receiptId: v.string(),
    text: v.string(),
  },
  handler: async (ctx, args) => {
    const row = await requireSubmission(ctx, args.receiptId);
    const text = args.text.trim();
    if (text.length < 1) {
      refuse("note_required", "Enter a note.");
    }
    if (text.length > INTAKE_NOTE_MAX) {
      refuse(
        "note_too_long",
        `Keep notes under ${INTAKE_NOTE_MAX} characters.`,
      );
    }
    const latest = await ctx.db
      .query("intakeEvents")
      .withIndex("by_receipt", (q) => q.eq("receiptId", row._id))
      .order("desc")
      .first();
    if (
      latest &&
      latest.by === args.actor.userId &&
      latest.entry.kind === "note" &&
      latest.entry.text === text
    ) {
      return { receiptId: row._id, eventId: latest._id, work: workOf(row) };
    }
    const eventId = await ctx.db.insert("intakeEvents", {
      receiptId: row._id,
      at: Date.now(),
      by: args.actor.userId,
      entry: { kind: "note", text },
    });
    return { receiptId: row._id, eventId, work: workOf(row) };
  },
});

export const close = internalMutation({
  args: {
    actor: actorV,
    receiptId: v.string(),
    outcome: intakeOutcomeInputV,
  },
  handler: async (ctx, args) => {
    const row = await requireSubmission(ctx, args.receiptId);
    if (!isOutcomeAllowed(row.kind, args.outcome.kind)) {
      refuse(
        "outcome_not_allowed",
        `Outcome "${args.outcome.kind}" is not allowed for ${row.kind} submissions.`,
      );
    }
    const normalized = normalizeOutcomeInput(ctx, args.outcome);
    const current = workOf(row);
    if (current.stage === "closed") {
      if (sameValue(current.outcome, normalized)) {
        return { receiptId: row._id, work: current };
      }
      refuse(
        "closed",
        "Submission is already closed with a different outcome. Reopen it first.",
      );
    }
    if (normalized.kind === "duplicate") {
      if (normalized.of === row._id) {
        refuse(
          "invalid_duplicate",
          "A submission cannot be marked as a duplicate of itself.",
        );
      }
      const target = await ctx.db.get(normalized.of);
      if (!target) {
        refuse("invalid_duplicate", "Duplicate target submission not found.");
      }
      const targetWork = workOf(target);
      if (
        targetWork.stage === "closed" &&
        targetWork.outcome.kind === "duplicate"
      ) {
        refuse(
          "invalid_duplicate",
          "Cannot mark as a duplicate of a submission that is itself closed as a duplicate.",
        );
      }
    }
    const now = Date.now();
    const nextWork: IntakeWork = {
      stage: "closed",
      outcome: normalized,
      at: now,
      by: args.actor.userId,
    };
    await ctx.db.patch(row._id, { work: nextWork });
    if (row.work?.stage === "new") {
      await bumpIntakeNew(ctx, row.kind, -1);
    }
    await ctx.db.insert("intakeEvents", {
      receiptId: row._id,
      at: now,
      by: args.actor.userId,
      entry: { kind: "closed", outcome: normalized },
    });
    return { receiptId: row._id, work: nextWork };
  },
});

export const reopen = internalMutation({
  args: {
    actor: actorV,
    receiptId: v.string(),
  },
  handler: async (ctx, args) => {
    const row = await requireSubmission(ctx, args.receiptId);
    const current = workOf(row);
    if (current.stage !== "closed") {
      return { receiptId: row._id, work: current };
    }
    const now = Date.now();
    const nextWork: IntakeWork = {
      stage: "open",
      owner: args.actor.userId,
      since: now,
    };
    await ctx.db.patch(row._id, { work: nextWork });
    await ctx.db.insert("intakeEvents", {
      receiptId: row._id,
      at: now,
      by: args.actor.userId,
      entry: { kind: "reopened" },
    });
    return { receiptId: row._id, work: nextWork };
  },
});

export const saveSettings = internalMutation({
  args: {
    actor: actorV,
    kind: intakeKind,
    recipients: v.array(v.string()),
    confirm: v.boolean(),
  },
  handler: async (ctx, args) => {
    const normalized: string[] = [];
    const seen = new Set<string>();
    for (const raw of args.recipients) {
      const address = raw.trim().toLowerCase();
      if (!address || address.length > EMAIL_LIMIT || !EMAIL_PATTERN.test(address)) {
        refuse("invalid_email", `Invalid recipient email address: "${raw}".`);
      }
      if (!seen.has(address)) {
        seen.add(address);
        normalized.push(address);
      }
    }
    if (normalized.length < 1) {
      refuse("recipients_required", "Enter at least one recipient email address.");
    }
    if (normalized.length > INTAKE_SETTINGS_MAX_RECIPIENTS) {
      refuse(
        "too_many_recipients",
        `At most ${INTAKE_SETTINGS_MAX_RECIPIENTS} recipient email addresses are allowed per form.`,
      );
    }

    const existing = await ctx.db
      .query("intakeSettings")
      .withIndex("by_kind", (q) => q.eq("kind", args.kind))
      .unique();
    if (
      existing &&
      existing.confirm === args.confirm &&
      sameValue(existing.recipients, normalized)
    ) {
      return {
        kind: existing.kind,
        recipients: existing.recipients,
        confirm: existing.confirm,
        updatedAt: existing.updatedAt,
        updatedBy: existing.updatedBy,
      };
    }

    const updatedAt = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, {
        recipients: normalized,
        confirm: args.confirm,
        updatedAt,
        updatedBy: args.actor.userId,
      });
    } else {
      await ctx.db.insert("intakeSettings", {
        kind: args.kind,
        recipients: normalized,
        confirm: args.confirm,
        updatedAt,
        updatedBy: args.actor.userId,
      });
    }
    return {
      kind: args.kind,
      recipients: normalized,
      confirm: args.confirm,
      updatedAt,
      updatedBy: args.actor.userId,
    };
  },
});

export const read = internalQuery({
  args: { receiptId: v.string() },
  handler: async (ctx, args): Promise<StoredIntake | null> => {
    const id = normalizeReceiptId(ctx.db, args.receiptId);
    if (!id) return null;
    const row = await ctx.db.get(id);
    if (!row) return null;
    return storedIntake(row);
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

async function requireSubmission(
  ctx: MutationCtx,
  receiptId: string,
): Promise<Doc<"intakeRequests">> {
  const id = normalizeReceiptId(ctx.db, receiptId);
  if (!id) refuse("not_found", "Form submission not found.");
  const row = await ctx.db.get(id);
  if (!row) refuse("not_found", "Form submission not found.");
  return row;
}

function normalizeOutcomeInput(
  ctx: MutationCtx,
  outcome: IntakeOutcomeInput,
): IntakeOutcome {
  switch (outcome.kind) {
    case "answered":
      return { kind: "answered" };
    case "quoted":
      return { kind: "quoted" };
    case "no_response":
      return { kind: "no_response" };
    case "spam":
      return { kind: "spam" };
    case "lost":
      return { kind: "lost", reason: outcome.reason };
    case "approved": {
      if (
        !Number.isInteger(outcome.limitCents) ||
        outcome.limitCents <= 0 ||
        outcome.limitCents > INTAKE_CREDIT_LIMIT_MAX_CENTS
      ) {
        refuse(
          "invalid_credit_limit",
          `Credit limit must be a positive integer up to ${INTAKE_CREDIT_LIMIT_MAX_CENTS} cents.`,
        );
      }
      return {
        kind: "approved",
        limitCents: outcome.limitCents,
        terms: outcome.terms,
      };
    }
    case "declined": {
      const reason = outcome.reason.trim();
      if (reason.length < 1 || reason.length > INTAKE_DECLINE_REASON_MAX) {
        refuse(
          "invalid_decline_reason",
          `Decline reason must be between 1 and ${INTAKE_DECLINE_REASON_MAX} characters.`,
        );
      }
      return { kind: "declined", reason };
    }
    case "duplicate": {
      const targetId = normalizeReceiptId(ctx.db, outcome.of);
      if (!targetId) {
        refuse("invalid_duplicate", "Duplicate target submission not found.");
      }
      return { kind: "duplicate", of: targetId };
    }
    default: {
      const unreachable: never = outcome;
      return unreachable;
    }
  }
}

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
