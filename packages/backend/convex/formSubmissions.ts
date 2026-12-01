import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { customerName } from "./clients";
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
import { companyKey } from "./lib/clients";
import {
  fallbackIntakeRecipient,
  intakeViewV,
  normalizeReceiptId,
  workOf,
  type ConfirmationState,
  type IntakeEntry,
  type IntakeStage,
  type IntakeWork,
  type StaffRef,
} from "./lib/intakeWork";
import { readIntakeNewCounts } from "./lib/queues";
import { intakeKind } from "./schema";
import { ths } from "./skus";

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
  work: IntakeWork;
  confirmation: ConfirmationState | null;
};

export type FormSubmissionEvent = {
  id: Id<"intakeEvents">;
  at: number;
  by: StaffRef;
  entry: IntakeEntry;
};

export type FormSubmissionKnownAs = {
  user: {
    id: Id<"storefrontCustomers">;
    name: string;
    email: string;
  } | null;
  clients: Array<{
    id: Id<"clients">;
    name: string;
    via: "user" | "company";
  }>;
  earlier: Array<{
    receiptId: Id<"intakeRequests">;
    kind: IntakeKind;
    recordedAt: number;
    stage: IntakeStage;
  }>;
};

export type FormSubmissionDetail = StoredIntake & {
  receiptId: Id<"intakeRequests">;
  work: IntakeWork;
  events: FormSubmissionEvent[];
  confirmation: ConfirmationState | null;
  knownAs: FormSubmissionKnownAs;
};

export type IntakeSettingView = {
  kind: IntakeKind;
  recipients: string[];
  confirm: boolean;
  isDefault: boolean;
  updatedAt: number | null;
  updatedBy: StaffRef | null;
};

export const counts = staffQuery({
  args: {},
  handler: async (ctx) => {
    return await readIntakeNewCounts(ctx);
  },
});

export const list = staffQuery({
  args: {
    kind: v.optional(intakeKind),
    view: v.optional(intakeViewV),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const kind = args.kind;
    const view = args.view ?? "all";
    const result = await paginateSubmissions(ctx, kind, view, args.paginationOpts);
    return { ...result, page: result.page.map(submissionRow) };
  },
});

export const detail = staffQuery({
  args: { receiptId: v.string() },
  handler: async (ctx, args): Promise<FormSubmissionDetail | null> => {
    const id = normalizeReceiptId(ctx.db, args.receiptId);
    if (!id) return null;
    const row = await ctx.db.get(id);
    if (!row) return null;
    const intake = parseStoredCanonical(row.canonical);
    if (!intake) return null;

    const email = row.email ?? intakeContact(intake).email.trim().toLowerCase();
    const [events, knownAs] = await Promise.all([
      ctx.db
        .query("intakeEvents")
        .withIndex("by_receipt", (q) => q.eq("receiptId", row._id))
        .order("asc")
        .collect(),
      buildKnownAs(ctx, row._id, email, intake),
    ]);

    return {
      receiptId: row._id,
      intake,
      notice: row.notice,
      providerStatus: row.providerStatus ?? null,
      recordedAt: row.recordedAt,
      work: workOf(row),
      events: events.map((event) => ({
        id: event._id,
        at: event.at,
        by: event.by,
        entry: event.entry,
      })),
      confirmation: row.confirmation ?? null,
      knownAs,
    };
  },
});

export const settings = staffQuery({
  args: {},
  handler: async (ctx): Promise<IntakeSettingView[]> => {
    const rows = await ctx.db.query("intakeSettings").collect();
    const byKind = new Map(rows.map((row) => [row.kind, row]));
    const fallback = fallbackIntakeRecipient();
    return INTAKE_KINDS.map((kind) => {
      const row = byKind.get(kind);
      if (!row) {
        return {
          kind,
          recipients: [fallback],
          confirm: true,
          isDefault: true,
          updatedAt: null,
          updatedBy: null,
        };
      }
      return {
        kind,
        recipients: row.recipients,
        confirm: row.confirm,
        isDefault: false,
        updatedAt: row.updatedAt,
        updatedBy: row.updatedBy,
      };
    });
  },
});

async function paginateSubmissions(
  ctx: QueryCtx,
  kind: IntakeKind | undefined,
  view: "new" | "open" | "mine" | "closed" | "all",
  paginationOpts: { numItems: number; cursor: string | null },
) {
  if (view === "all") {
    return kind !== undefined
      ? await ctx.db
          .query("intakeRequests")
          .withIndex("by_kind_recorded", (q) => q.eq("kind", kind))
          .order("desc")
          .paginate(paginationOpts)
      : await ctx.db
          .query("intakeRequests")
          .withIndex("by_recorded")
          .order("desc")
          .paginate(paginationOpts);
  }
  if (view === "mine") {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError({ code: "unauthenticated" });
    const owner = identity.subject;
    return kind !== undefined
      ? await ctx.db
          .query("intakeRequests")
          .withIndex("by_kind_owner_recorded", (q) =>
            q.eq("kind", kind).eq("work.owner", owner),
          )
          .order("desc")
          .paginate(paginationOpts)
      : await ctx.db
          .query("intakeRequests")
          .withIndex("by_owner_recorded", (q) => q.eq("work.owner", owner))
          .order("desc")
          .paginate(paginationOpts);
  }
  const order = view === "new" ? "asc" : "desc";
  return kind !== undefined
    ? await ctx.db
        .query("intakeRequests")
        .withIndex("by_kind_stage_recorded", (q) =>
          q.eq("kind", kind).eq("work.stage", view),
        )
        .order(order)
        .paginate(paginationOpts)
    : await ctx.db
        .query("intakeRequests")
        .withIndex("by_stage_recorded", (q) => q.eq("work.stage", view))
        .order(order)
        .paginate(paginationOpts);
}

async function buildKnownAs(
  ctx: QueryCtx,
  receiptId: Id<"intakeRequests">,
  email: string,
  intake: NormalizedIntake,
): Promise<FormSubmissionKnownAs> {
  const companyName =
    intake.kind === "quote"
      ? intake.organization
      : intake.kind === "credit_application"
        ? intake.businessName
        : undefined;
  const key = companyKey(companyName);

  const [site, customers, links, companyMatches, sameEmailRows] = await Promise.all([
    ths(ctx),
    ctx.db
      .query("storefrontCustomers")
      .withIndex("by_email", (q) => q.eq("email", email))
      .collect(),
    ctx.db
      .query("clientUserLinks")
      .withIndex("by_email", (q) => q.eq("email", email))
      .collect(),
    key
      ? ctx.db
          .query("clientCompanyNames")
          .withIndex("by_key", (q) => q.eq("key", key))
          .collect()
      : Promise.resolve([]),
    ctx.db
      .query("intakeRequests")
      .withIndex("by_email", (q) => q.eq("email", email))
      .order("desc")
      .take(11),
  ]);

  const thsCustomers = site
    ? customers.filter((row) => row.storefrontId === site.storefront._id)
    : [];
  const candidateCustomers = thsCustomers.length > 0 ? thsCustomers : customers;
  const matchedCustomer =
    candidateCustomers.find((row) => row.clerkUserId !== undefined) ??
    candidateCustomers[0] ??
    null;

  const user = matchedCustomer
    ? {
        id: matchedCustomer._id,
        name:
          customerName(matchedCustomer) ||
          matchedCustomer.email.trim().toLowerCase(),
        email: matchedCustomer.email.trim().toLowerCase(),
      }
    : null;

  const clientVia = new Map<Id<"clients">, "user" | "company">();
  for (const link of links) {
    if (link.status.kind === "linked" && !clientVia.has(link.clientId)) {
      clientVia.set(link.clientId, "user");
    }
  }
  for (const match of companyMatches) {
    if (!clientVia.has(match.clientId)) {
      clientVia.set(match.clientId, "company");
    }
  }

  const clientEntries = await Promise.all(
    [...clientVia.entries()].map(async ([clientId, via]) => {
      const client = await ctx.db.get(clientId);
      if (!client) return null;
      return { id: client._id, name: client.name, via };
    }),
  );
  const clients = clientEntries.filter(
    (entry): entry is NonNullable<typeof entry> => entry !== null,
  );

  const earlier = sameEmailRows
    .filter((other) => other._id !== receiptId)
    .slice(0, 10)
    .map((other) => ({
      receiptId: other._id,
      kind: other.kind,
      recordedAt: other.recordedAt,
      stage: workOf(other).stage,
    }));

  return { user, clients, earlier };
}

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
    work: workOf(row),
    confirmation: row.confirmation ?? null,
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
