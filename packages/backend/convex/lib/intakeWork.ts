import { v, type Infer } from "convex/values";

import type { Id } from "../_generated/dataModel";
import type { IntakeKind } from "../intakePayload";

/** Clerk user id, matching `by: actor.userId` on existing staff writes. */
export type StaffRef = string;

export const INTAKE_STAGES = ["new", "open", "closed"] as const;
export const intakeStageV = v.union(
  v.literal("new"),
  v.literal("open"),
  v.literal("closed"),
);
export type IntakeStage = Infer<typeof intakeStageV>;

export const INTAKE_VIEWS = ["new", "open", "mine", "closed", "all"] as const;
export const intakeViewV = v.union(
  v.literal("new"),
  v.literal("open"),
  v.literal("mine"),
  v.literal("closed"),
  v.literal("all"),
);
export type IntakeView = Infer<typeof intakeViewV>;

export const LOST_REASONS = [
  "price",
  "other_supplier",
  "not_a_fit",
  "other",
] as const;
export const lostReasonV = v.union(
  v.literal("price"),
  v.literal("other_supplier"),
  v.literal("not_a_fit"),
  v.literal("other"),
);
export type LostReason = Infer<typeof lostReasonV>;

export const creditTermsV = v.literal("net_30");
export type CreditTerms = Infer<typeof creditTermsV>;

export const intakeOutcomeV = v.union(
  v.object({ kind: v.literal("answered") }),
  v.object({ kind: v.literal("quoted") }),
  v.object({ kind: v.literal("lost"), reason: lostReasonV }),
  v.object({
    kind: v.literal("approved"),
    limitCents: v.number(),
    terms: creditTermsV,
  }),
  v.object({ kind: v.literal("declined"), reason: v.string() }),
  v.object({ kind: v.literal("no_response") }),
  v.object({ kind: v.literal("duplicate"), of: v.id("intakeRequests") }),
  v.object({ kind: v.literal("spam") }),
);
export type IntakeOutcome = Infer<typeof intakeOutcomeV>;
export type IntakeOutcomeKind = IntakeOutcome["kind"];

/** Command input validator for `intake.close`: accepts a string reference for `duplicate.of` and normalizes it in the mutation. */
export const intakeOutcomeInputV = v.union(
  v.object({ kind: v.literal("answered") }),
  v.object({ kind: v.literal("quoted") }),
  v.object({ kind: v.literal("lost"), reason: lostReasonV }),
  v.object({
    kind: v.literal("approved"),
    limitCents: v.number(),
    terms: creditTermsV,
  }),
  v.object({ kind: v.literal("declined"), reason: v.string() }),
  v.object({ kind: v.literal("no_response") }),
  v.object({ kind: v.literal("duplicate"), of: v.string() }),
  v.object({ kind: v.literal("spam") }),
);
export type IntakeOutcomeInput = Infer<typeof intakeOutcomeInputV>;

export const intakeWorkV = v.union(
  v.object({ stage: v.literal("new") }),
  v.object({ stage: v.literal("open"), owner: v.string(), since: v.number() }),
  v.object({
    stage: v.literal("closed"),
    outcome: intakeOutcomeV,
    at: v.number(),
    by: v.string(),
  }),
);
export type IntakeWork = Infer<typeof intakeWorkV>;

export const OUTCOMES = {
  contact: ["answered", "no_response", "duplicate", "spam"],
  quote: ["quoted", "lost", "no_response", "duplicate", "spam"],
  individual: ["answered", "no_response", "duplicate", "spam"],
  credit_application: [
    "approved",
    "declined",
    "no_response",
    "duplicate",
    "spam",
  ],
} as const satisfies Record<IntakeKind, readonly IntakeOutcome["kind"][]>;

export const OUTCOME_LABELS: Record<IntakeOutcome["kind"], string> = {
  answered: "Answered",
  quoted: "Quoted",
  lost: "Lost",
  approved: "Approved",
  declined: "Declined",
  no_response: "No response",
  duplicate: "Duplicate",
  spam: "Spam",
};

export const LOST_REASON_LABELS: Record<LostReason, string> = {
  price: "Price",
  other_supplier: "Other supplier",
  not_a_fit: "Not a fit",
  other: "Other",
};

export const intakeEntryV = v.union(
  v.object({ kind: v.literal("taken"), from: v.optional(v.string()) }),
  v.object({ kind: v.literal("note"), text: v.string() }),
  v.object({ kind: v.literal("closed"), outcome: intakeOutcomeV }),
  v.object({ kind: v.literal("reopened") }),
);
export type IntakeEntry = Infer<typeof intakeEntryV>;

export const CONFIRMATION_STATES = [
  "pending",
  "sending",
  "sent",
  "rejected",
  "unknown",
  "skipped",
] as const;
export const confirmationStateV = v.union(
  v.literal("pending"),
  v.literal("sending"),
  v.literal("sent"),
  v.literal("rejected"),
  v.literal("unknown"),
  v.literal("skipped"),
);
export type ConfirmationState = Infer<typeof confirmationStateV>;

export const INTAKE_NOTE_MAX = 2_000;
export const INTAKE_DECLINE_REASON_MAX = 500;
export const INTAKE_CREDIT_LIMIT_MAX_CENTS = 100_000_000;
export const INTAKE_SETTINGS_MAX_RECIPIENTS = 10;
export const INTAKE_CONFIRMATION_COOLDOWN_MS = 3_600_000;
export const DEFAULT_INTAKE_RECIPIENT = "customercare@totalhealth.supply";

const RECEIPT_ID_PATTERN = /^[a-z0-9]+(?:;[A-Za-z0-9_]+)?$/;

export function workOf(row: { work?: IntakeWork }): IntakeWork {
  return row.work ?? { stage: "new" };
}

export function isOutcomeAllowed(
  kind: IntakeKind,
  outcomeKind: IntakeOutcome["kind"],
): boolean {
  return (OUTCOMES[kind] as readonly IntakeOutcome["kind"][]).includes(
    outcomeKind,
  );
}

export function fallbackIntakeRecipient(): string {
  return process.env.CONTACT_EMAIL_TO?.trim() || DEFAULT_INTAKE_RECIPIENT;
}

export function normalizeReceiptId(
  db: {
    normalizeId: (
      tableName: "intakeRequests",
      id: string,
    ) => Id<"intakeRequests"> | null;
  },
  raw: string,
): Id<"intakeRequests"> | null {
  const trimmed = raw.trim();
  if (!RECEIPT_ID_PATTERN.test(trimmed)) return null;
  try {
    return db.normalizeId("intakeRequests", trimmed);
  } catch {
    return null;
  }
}
