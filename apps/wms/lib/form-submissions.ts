import {
  INTAKE_FORM_META,
  INTAKE_KINDS,
  isIntakeKind,
  type IntakeAddress,
  type IntakeKind,
  type NoticeState,
} from "@ths/backend/intake";
import {
  INTAKE_CREDIT_LIMIT_MAX_CENTS,
  INTAKE_DECLINE_REASON_MAX,
  INTAKE_SETTINGS_MAX_RECIPIENTS,
  LOST_REASONS,
  LOST_REASON_LABELS,
  OUTCOMES,
  OUTCOME_LABELS,
  isOutcomeAllowed,
  type ConfirmationState,
  type IntakeEntry,
  type IntakeOutcome,
  type IntakeOutcomeInput,
  type IntakeOutcomeKind,
  type IntakeStage,
  type IntakeView,
  type LostReason,
} from "@ths/backend/intake-work";

import { resolveStaffName, type StaffDirectory } from "./staff-names";

export type FormTab = "all" | IntakeKind;

export type BadgeTone = "positive" | "neutral" | "caution" | "info" | "critical";

export const DEFAULT_FORM_VIEW: IntakeView = "new";

export const FORM_VIEWS = [
  { id: "new", label: "New" },
  { id: "mine", label: "Mine" },
  { id: "open", label: "Open" },
  { id: "closed", label: "Closed" },
  { id: "all", label: "All" },
] as const satisfies ReadonlyArray<{ id: IntakeView; label: string }>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_LIMIT = 254;
const PLAIN_DOLLARS_PATTERN = /^(?:\d+(?:\.\d+)?|\.\d+)$/;
const GROUPED_DOLLARS_PATTERN = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;

export function parseFormTab(raw: string | null | undefined): FormTab {
  return isIntakeKind(raw) ? raw : "all";
}

export function parseFormView(raw: string | null | undefined): IntakeView {
  return (
    FORM_VIEWS.find((entry) => entry.id === raw)?.id ?? DEFAULT_FORM_VIEW
  );
}

export function intakeHref({
  form,
  view = DEFAULT_FORM_VIEW,
}: {
  form: FormTab;
  view?: IntakeView;
}): string {
  const params = new URLSearchParams();
  if (form !== "all") params.set("form", form);
  if (view !== DEFAULT_FORM_VIEW) params.set("view", view);
  const query = params.toString();
  return query === "" ? "/intake" : `/intake?${query}`;
}

export function formTabHref(
  tab: FormTab,
  view: IntakeView = DEFAULT_FORM_VIEW,
): string {
  return intakeHref({ form: tab, view });
}

export function buildFormTabs(
  active: FormTab,
  counts?: { newTotal: number; new: Record<IntakeKind, number> },
  view: IntakeView = DEFAULT_FORM_VIEW,
): Array<{ href: string; label: string; active: boolean; count: number | null }> {
  return [
    {
      href: formTabHref("all", view),
      label: "All",
      active: active === "all",
      count: counts ? counts.newTotal : null,
    },
    ...INTAKE_KINDS.map((kind) => ({
      href: formTabHref(kind, view),
      label: INTAKE_FORM_META[kind].label,
      active: active === kind,
      count: counts ? counts.new[kind] : null,
    })),
  ];
}

export function kindBadgeTone(kind: IntakeKind): BadgeTone {
  switch (kind) {
    case "contact":
      return "neutral";
    case "quote":
      return "info";
    case "individual":
      return "positive";
    case "credit_application":
      return "caution";
    default: {
      const unreachable: never = kind;
      return unreachable;
    }
  }
}

export function stageBadgeMeta(stage: IntakeStage): {
  label: string;
  tone: BadgeTone;
} {
  switch (stage) {
    case "new":
      return { label: "New", tone: "info" };
    case "open":
      return { label: "Open", tone: "caution" };
    case "closed":
      return { label: "Closed", tone: "neutral" };
    default: {
      const unreachable: never = stage;
      return unreachable;
    }
  }
}

export function outcomeBadgeTone(kind: IntakeOutcomeKind): BadgeTone {
  switch (kind) {
    case "answered":
    case "quoted":
    case "approved":
      return "positive";
    case "lost":
    case "no_response":
    case "duplicate":
      return "neutral";
    case "declined":
    case "spam":
      return "critical";
    default: {
      const unreachable: never = kind;
      return unreachable;
    }
  }
}

export function noticeBadgeMeta(notice: NoticeState): {
  label: string;
  tone: BadgeTone;
} {
  switch (notice) {
    case "accepted":
      return { label: "Email accepted", tone: "positive" };
    case "pending":
      return { label: "Email pending", tone: "neutral" };
    case "sending":
      return { label: "Sending email", tone: "info" };
    case "unconfigured":
      return { label: "Email not configured", tone: "neutral" };
    case "rejected":
      return { label: "Email rejected", tone: "critical" };
    case "unknown":
      return { label: "Delivery unconfirmed", tone: "caution" };
    default: {
      const unreachable: never = notice;
      return unreachable;
    }
  }
}

export function formatCents(cents: number): string {
  return (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  });
}

export function formatOutcomeSummary(outcome: IntakeOutcome): string {
  const base = OUTCOME_LABELS[outcome.kind];
  switch (outcome.kind) {
    case "answered":
    case "quoted":
    case "no_response":
    case "spam":
    case "duplicate":
      return base;
    case "lost":
      return `${base} (${LOST_REASON_LABELS[outcome.reason]})`;
    case "approved":
      return `${base} (${formatCents(outcome.limitCents)}, Net 30)`;
    case "declined":
      return `${base} (${outcome.reason})`;
    default: {
      const unreachable: never = outcome;
      return unreachable;
    }
  }
}

export type DollarParseResult =
  | { ok: true; cents: number }
  | { ok: false; error: string };

export function parseDollarsToCents(raw: string): DollarParseResult {
  const trimmed = raw.trim();
  const stripped = trimmed.startsWith("$") ? trimmed.slice(1).trim() : trimmed;
  if (!stripped) {
    return { ok: false, error: "Enter a credit limit in dollars." };
  }
  if (stripped.startsWith("-")) {
    return { ok: false, error: "Credit limit must be greater than $0." };
  }
  if (
    !PLAIN_DOLLARS_PATTERN.test(stripped) &&
    !GROUPED_DOLLARS_PATTERN.test(stripped)
  ) {
    return {
      ok: false,
      error: "Enter a valid dollar amount, such as 25000 or 25,000.00.",
    };
  }
  const [wholeRaw, fracRaw] = stripped.split(".");
  if (fracRaw !== undefined && fracRaw.length > 2) {
    return {
      ok: false,
      error: "Enter whole dollars or up to two decimal places.",
    };
  }
  const wholeDigits = (wholeRaw.replaceAll(",", "") || "0").replace(/^0+/, "") || "0";
  const centsDigits = (fracRaw ?? "").padEnd(2, "0");
  if (wholeDigits.length > 9) {
    return {
      ok: false,
      error: `Credit limit cannot exceed ${formatCents(INTAKE_CREDIT_LIMIT_MAX_CENTS)}.`,
    };
  }
  const cents = Number(wholeDigits) * 100 + Number(centsDigits);
  if (cents <= 0) {
    return { ok: false, error: "Credit limit must be greater than $0." };
  }
  if (cents > INTAKE_CREDIT_LIMIT_MAX_CENTS) {
    return {
      ok: false,
      error: `Credit limit cannot exceed ${formatCents(INTAKE_CREDIT_LIMIT_MAX_CENTS)}.`,
    };
  }
  return { ok: true, cents };
}

export type CloseDialogState = {
  outcomeKind: IntakeOutcomeKind | "";
  lostReason: LostReason | "";
  creditLimitDollars: string;
  declineReason: string;
  duplicateOf: string;
};

export type CloseOutcomeResult =
  | { ok: true; outcome: IntakeOutcomeInput }
  | { ok: false; error: string };

export function initialCloseDialogState(
  kind: IntakeKind,
  earlierIds: readonly string[] = [],
): CloseDialogState {
  return {
    outcomeKind: OUTCOMES[kind][0],
    lostReason: LOST_REASONS[0],
    creditLimitDollars: "",
    declineReason: "",
    duplicateOf: earlierIds[0] ?? "",
  };
}

export function buildCloseOutcome(
  kind: IntakeKind,
  state: CloseDialogState,
  earlierIds?: readonly string[],
): CloseOutcomeResult {
  if (!state.outcomeKind) {
    return { ok: false, error: "Select an outcome." };
  }
  if (!isOutcomeAllowed(kind, state.outcomeKind)) {
    return {
      ok: false,
      error: `${OUTCOME_LABELS[state.outcomeKind]} is not allowed for this form.`,
    };
  }
  switch (state.outcomeKind) {
    case "answered":
      return { ok: true, outcome: { kind: "answered" } };
    case "quoted":
      return { ok: true, outcome: { kind: "quoted" } };
    case "no_response":
      return { ok: true, outcome: { kind: "no_response" } };
    case "spam":
      return { ok: true, outcome: { kind: "spam" } };
    case "lost": {
      const reason = LOST_REASONS.find((entry) => entry === state.lostReason);
      if (!reason) {
        return { ok: false, error: "Select a lost reason." };
      }
      return { ok: true, outcome: { kind: "lost", reason } };
    }
    case "approved": {
      const parsed = parseDollarsToCents(state.creditLimitDollars);
      if (!parsed.ok) return parsed;
      return {
        ok: true,
        outcome: {
          kind: "approved",
          limitCents: parsed.cents,
          terms: "net_30",
        },
      };
    }
    case "declined": {
      const reason = state.declineReason.trim();
      if (reason.length < 1) {
        return { ok: false, error: "Enter a reason for declining." };
      }
      if (reason.length > INTAKE_DECLINE_REASON_MAX) {
        return {
          ok: false,
          error: `Keep the reason under ${INTAKE_DECLINE_REASON_MAX} characters.`,
        };
      }
      return { ok: true, outcome: { kind: "declined", reason } };
    }
    case "duplicate": {
      if (earlierIds !== undefined && earlierIds.length === 0) {
        return {
          ok: false,
          error: "No earlier submissions from this email to mark as duplicate.",
        };
      }
      const target = state.duplicateOf.trim();
      if (!target) {
        return {
          ok: false,
          error: "Select the earlier submission this duplicates.",
        };
      }
      if (earlierIds !== undefined && !earlierIds.includes(target)) {
        return {
          ok: false,
          error: "Select one of the earlier submissions from this email.",
        };
      }
      return { ok: true, outcome: { kind: "duplicate", of: target } };
    }
    default: {
      const unreachable: never = state.outcomeKind;
      return unreachable;
    }
  }
}

export type ConfirmationTimelineInfo = {
  state: "sent" | "skipped" | "failed" | "pending";
  label: string;
  detail: string | null;
  tone: BadgeTone;
};

export function describeConfirmationState(
  state: ConfirmationState,
): ConfirmationTimelineInfo {
  switch (state) {
    case "sent":
      return {
        state: "sent",
        label: "Confirmation email sent",
        detail: null,
        tone: "positive",
      };
    case "skipped":
      return {
        state: "skipped",
        label: "Confirmation email skipped",
        detail:
          "Not sent. Confirmations are off for this form, email is not set up, or this address received one in the last hour.",
        tone: "neutral",
      };
    case "rejected":
      return {
        state: "failed",
        label: "Confirmation email failed",
        detail: "The email provider rejected the confirmation message.",
        tone: "critical",
      };
    case "unknown":
      return {
        state: "failed",
        label: "Confirmation email failed",
        detail: "Confirmation delivery could not be confirmed.",
        tone: "caution",
      };
    case "pending":
      return {
        state: "pending",
        label: "Confirmation email pending",
        detail: null,
        tone: "neutral",
      };
    case "sending":
      return {
        state: "pending",
        label: "Confirmation email pending",
        detail: "Sending now.",
        tone: "info",
      };
    default: {
      const unreachable: never = state;
      return unreachable;
    }
  }
}

export function describeTimelineEntry(
  entry: IntakeEntry,
  staff: StaffDirectory,
): string {
  switch (entry.kind) {
    case "taken":
      return entry.from
        ? `Took it over from ${resolveStaffName(staff, entry.from, { selfLabel: "you" })}`
        : "Took it";
    case "note":
      return entry.text;
    case "closed":
      return `Closed as ${formatOutcomeSummary(entry.outcome)}`;
    case "reopened":
      return "Reopened";
    default: {
      const unreachable: never = entry;
      return unreachable;
    }
  }
}

export type RecipientEditResult =
  | { ok: true; recipients: string[] }
  | { ok: false; error: string };

export function addRecipient(
  current: readonly string[],
  raw: string,
  max: number = INTAKE_SETTINGS_MAX_RECIPIENTS,
): RecipientEditResult {
  const address = raw.trim().toLowerCase();
  if (!address || address.length > EMAIL_LIMIT || !EMAIL_PATTERN.test(address)) {
    return { ok: false, error: "Enter a valid email address." };
  }
  const normalizedCurrent = current.map((entry) => entry.trim().toLowerCase());
  if (normalizedCurrent.includes(address)) {
    return { ok: false, error: `${address} is already on the list.` };
  }
  if (normalizedCurrent.length >= max) {
    return {
      ok: false,
      error: `At most ${max} recipient email addresses are allowed per form.`,
    };
  }
  return { ok: true, recipients: [...current, address] };
}

export function removeRecipient(
  current: readonly string[],
  address: string,
): string[] {
  const target = address.trim().toLowerCase();
  return current.filter((entry) => entry.trim().toLowerCase() !== target);
}

export function validateRecipientsForSave(
  recipients: readonly string[],
  max: number = INTAKE_SETTINGS_MAX_RECIPIENTS,
): RecipientEditResult {
  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const raw of recipients) {
    const address = raw.trim().toLowerCase();
    if (
      !address ||
      address.length > EMAIL_LIMIT ||
      !EMAIL_PATTERN.test(address)
    ) {
      return { ok: false, error: `Invalid recipient email address: "${raw}".` };
    }
    if (!seen.has(address)) {
      seen.add(address);
      normalized.push(address);
    }
  }
  if (normalized.length < 1) {
    return {
      ok: false,
      error: "Enter at least one recipient email address.",
    };
  }
  if (normalized.length > max) {
    return {
      ok: false,
      error: `At most ${max} recipient email addresses are allowed per form.`,
    };
  }
  return { ok: true, recipients: normalized };
}

export function hasUnsavedFormSettings(
  saved: { recipients: readonly string[]; confirm: boolean },
  draft: { recipients: readonly string[]; confirm: boolean } | null,
): boolean {
  if (!draft) return false;
  if (draft.confirm !== saved.confirm) return true;
  if (draft.recipients.length !== saved.recipients.length) return true;
  return draft.recipients.some(
    (entry, index) => entry !== saved.recipients[index],
  );
}

export function formatIntakeAddress(address: IntakeAddress): string[] {
  const street = address.street.trim();
  const suite = address.suite?.trim();
  const streetLine = suite ? `${street}, ${suite}` : street;
  const statePostal = [address.state.trim(), address.postalCode.trim()]
    .filter(Boolean)
    .join(" ");
  const localityLine = [address.city.trim(), statePostal]
    .filter(Boolean)
    .join(", ");
  return [streetLine, localityLine].filter(Boolean);
}

export function submissionSourcePath(
  kind: IntakeKind,
  sourcePath: string | null | undefined,
): string {
  const trimmed = sourcePath?.trim();
  return trimmed ? trimmed : INTAKE_FORM_META[kind].route;
}

export function isEmbeddedSourcePath(
  kind: IntakeKind,
  sourcePath: string | null | undefined,
): boolean {
  return submissionSourcePath(kind, sourcePath) !== INTAKE_FORM_META[kind].route;
}
