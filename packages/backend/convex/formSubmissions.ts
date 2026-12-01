import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import {
  INTAKE_KINDS,
  intakeContact,
  intakeSummary,
  parseIntake,
  type IntakeKind,
  type NormalizedIntake,
  type NoticeState,
  type StoredIntake,
} from "./intakePayload";
import { staffQuery } from "./lib/access";
import { intakeKind } from "./schema";

const RECEIPT_ID_PATTERN = /^[a-z0-9]+(?:;[A-Za-z0-9_]+)?$/;

export type FormSubmissionRow = {
  receiptId: Id<"intakeRequests">;
  kind: IntakeKind;
  label: string;
  notice: NoticeState;
  providerStatus: number | null;
  recordedAt: number;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  organization: string | null;
  highlights: string[];
  excerpt: string | null;
  sourcePath: string | null;
  campaign: string | null;
};

export const counts = staffQuery({
  args: {},
  handler: async (ctx) => {
    const entries = await Promise.all(
      INTAKE_KINDS.map(async (kind) => {
        const rows = await ctx.db
          .query("intakeRequests")
          .withIndex("by_kind_recorded", (q) => q.eq("kind", kind))
          .collect();
        return [kind, rows.length] as const;
      }),
    );
    const byKind: Record<IntakeKind, number> = {
      contact: 0,
      quote: 0,
      individual: 0,
      credit_application: 0,
    };
    let total = 0;
    for (const [kind, count] of entries) {
      byKind[kind] = count;
      total += count;
    }
    return { total, byKind };
  },
});

export const list = staffQuery({
  args: {
    kind: v.optional(intakeKind),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const kind = args.kind;
    const result =
      kind !== undefined
        ? await ctx.db
            .query("intakeRequests")
            .withIndex("by_kind_recorded", (q) => q.eq("kind", kind))
            .order("desc")
            .paginate(args.paginationOpts)
        : await ctx.db
            .query("intakeRequests")
            .withIndex("by_recorded")
            .order("desc")
            .paginate(args.paginationOpts);
    return { ...result, page: result.page.map(submissionRow) };
  },
});

export const detail = staffQuery({
  args: { receiptId: v.string() },
  handler: async (ctx, args): Promise<StoredIntake | null> => {
    if (!RECEIPT_ID_PATTERN.test(args.receiptId)) return null;
    try {
      const id = ctx.db.normalizeId("intakeRequests", args.receiptId);
      if (!id) return null;
      const row = await ctx.db.get(id);
      if (!row) return null;
      const intake = parseStoredCanonical(row.canonical);
      if (!intake) return null;
      return {
        receiptId: row._id,
        intake,
        notice: row.notice,
        providerStatus: row.providerStatus ?? null,
        recordedAt: row.recordedAt,
      };
    } catch {
      return null;
    }
  },
});

function submissionRow(row: Doc<"intakeRequests">): FormSubmissionRow {
  const intake = parseStoredCanonical(row.canonical);
  const contact = intake ? intakeContact(intake) : null;
  const summary = intake ? intakeSummary(intake) : null;
  return {
    receiptId: row._id,
    kind: row.kind,
    label: row.label,
    notice: row.notice,
    providerStatus: row.providerStatus ?? null,
    recordedAt: row.recordedAt,
    contactName: contact?.name ?? null,
    contactEmail: contact?.email ?? null,
    contactPhone: contact?.phone ?? null,
    organization: contact?.organization ?? null,
    highlights: summary?.highlights ?? [],
    excerpt: summary?.excerpt ?? null,
    sourcePath: intake?.sourcePath ?? null,
    campaign: intake?.campaign ?? null,
  };
}

function parseStoredCanonical(canonical: string): NormalizedIntake | null {
  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(canonical);
  } catch {
    return null;
  }
  const parsed = parseIntake(parsedBody);
  return parsed.ok ? parsed.intake : null;
}
