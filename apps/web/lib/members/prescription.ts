import type { api } from "@ths/backend/api";
import {
  addDays,
  businessDay,
  EXPIRING_DAYS,
  LICENSE_DOCUMENT_MAX_BYTES,
  LICENSE_DOCUMENT_TYPES,
  type LicenseDocument,
  MEMBERSHIP_DECLINED_RX_REASON,
  MEMBERSHIP_REVOKED_RX_REASON,
  type RxStanding,
  type ShopperLicense,
} from "@ths/backend/licenses";
import type { FunctionArgs } from "convex/server";

import { US_STATES } from "@/lib/checkout/address";
import { TURNAROUND, type Member, type Refusal } from "@/lib/members/onboarding";

export type RxRequestInput = FunctionArgs<typeof api.members.requestRxApproval>;
export type RxRenewInput = FunctionArgs<typeof api.members.renewLicense>;
export type SignupRx = NonNullable<FunctionArgs<typeof api.members.join>["rx"]>;

export const LICENSE_FILE_ACCEPT = [...LICENSE_DOCUMENT_TYPES, ".pdf", ".jpg", ".jpeg", ".png", ".webp"].join(",");

/** Why a picked file cannot be uploaded, or null when it can. Mirrors the bucket's own check. */
export function licenseFileProblem(file: { type: string; size: number }): string | null {
  if (!(LICENSE_DOCUMENT_TYPES as ReadonlyArray<string>).includes(file.type)) return "Choose a PDF, JPG, PNG, or WebP file.";
  if (file.size <= 0) return "That file is empty. Choose another.";
  if (file.size > LICENSE_DOCUMENT_MAX_BYTES) return "That file is over 10 MB. Choose a smaller file.";
  return null;
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Field names of the membership page's request form, so a backend refusal lands on the input it is about. */
export const RX_FIELDS = {
  state: "licenseState",
  number: "licenseNumber",
  practitioner: "rx.practitioner",
  document: "rx.document",
} as const;

/**
 * Field names of the practice form's prescription block. Its license fields
 * are the prescriber's, apart from the practice license above them.
 */
export const SIGNUP_RX_FIELDS = {
  state: "rx.state",
  number: "rx.licenseNumber",
  practitioner: RX_FIELDS.practitioner,
  document: RX_FIELDS.document,
} as const;

type RxFields = { state: string; number: string; practitioner: string; document: string };

/** What a form says when the license file failed to upload and the applicant submits anyway. */
export const UPLOAD_FAILED_REFUSAL = "Your license file did not upload. Try again, or remove it to apply without it.";

const DOCUMENT_INPUTS = {
  key: `${RX_FIELDS.document}.key`,
  name: `${RX_FIELDS.document}.name`,
  contentType: `${RX_FIELDS.document}.contentType`,
  size: `${RX_FIELDS.document}.size`,
} as const;

/** The hidden inputs an uploaded document writes into its form. */
export function documentInputs(document: LicenseDocument): Array<{ name: string; value: string }> {
  return [
    { name: DOCUMENT_INPUTS.key, value: document.key },
    { name: DOCUMENT_INPUTS.name, value: document.name },
    { name: DOCUMENT_INPUTS.contentType, value: document.contentType },
    { name: DOCUMENT_INPUTS.size, value: String(document.size) },
  ];
}

/** The uploaded document a form carries, or undefined when none was uploaded. */
export function readLicenseDocument(data: FormData): LicenseDocument | undefined {
  const text = (name: string) => String(data.get(name) ?? "");
  const key = text(DOCUMENT_INPUTS.key);
  const size = Number(text(DOCUMENT_INPUTS.size));
  if (key === "" || !Number.isInteger(size) || size <= 0) return undefined;
  return { key, name: text(DOCUMENT_INPUTS.name), contentType: text(DOCUMENT_INPUTS.contentType), size };
}

export const SIGNUP_RX_CHOICE = "rx";
export const SIGNUP_RX_RESUME = "rx.resume";

/** The signup form's prescription answer. Undefined when the practice did not ask, so an edit leaves licenses alone. */
export function readSignupRx(data: FormData): SignupRx | undefined {
  if (data.get(SIGNUP_RX_CHOICE) !== "yes") return undefined;
  const text = (name: string) => String(data.get(name) ?? "");
  const document = readLicenseDocument(data);
  return {
    practitioner: text(SIGNUP_RX_FIELDS.practitioner),
    state: text(SIGNUP_RX_FIELDS.state),
    licenseNumber: text(SIGNUP_RX_FIELDS.number),
    ...(document ? { document } : {}),
  };
}

/** Held states the applicant checked to resume on reapply. Empty when General supplies only is chosen. */
export function readSignupResume(data: FormData): string[] {
  if (data.get(SIGNUP_RX_CHOICE) === "no") return [];
  return data
    .getAll(SIGNUP_RX_RESUME)
    .map((value) => String(value).trim())
    .filter((value) => value !== "");
}

export const RX_REMOVE_DOCUMENT = "rx.removeDocument";

/** The hub's request form. The backend checks every field. */
export function readRxRequest(data: FormData): RxRequestInput {
  const document = readLicenseDocument(data);
  return {
    state: String(data.get(RX_FIELDS.state) ?? ""),
    number: String(data.get(RX_FIELDS.number) ?? ""),
    practitioner: String(data.get(RX_FIELDS.practitioner) ?? ""),
    ...(document ? { document } : {}),
  };
}

/** The hub's renewal form, including explicit removal of an existing renewal file. */
export function readRxRenew(data: FormData): RxRenewInput {
  const base = readRxRequest(data);
  const removeDocument = data.get(RX_REMOVE_DOCUMENT) === "1" && !base.document;
  return removeDocument ? { ...base, removeDocument: true } : base;
}

/** A license refusal pointed at the field it is about in `fields`. Other refusals pass through. */
export function withRxField(refusal: Refusal, fields: RxFields = RX_FIELDS): Refusal {
  const byCode: Partial<Record<string, string>> = {
    invalid_state: fields.state,
    invalid_number: fields.number,
    invalid_practitioner: fields.practitioner,
    invalid_document: fields.document,
  };
  const field = refusal.field ?? byCode[refusal.code];
  return field ? { ...refusal, field } : refusal;
}

const DAY_FORMAT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** A YYYY-MM-DD calendar day, such as a license expiry, as "Dec 31, 2027". */
export function formatDay(day: string): string {
  return DAY_FORMAT.format(new Date(`${day}T00:00:00Z`));
}

/** Today on the business calendar. A page reads it once and hands it down, so server and browser agree. */
export function businessToday(): string {
  return businessDay(Date.now());
}

/** A moment, as the day it fell on in the business calendar. */
export function formatAt(at: number): string {
  return formatDay(businessDay(at));
}

export function stateName(code: string): string {
  return US_STATES.find((state) => state.code === code)?.name ?? code;
}

export type Membership = Member["client"]["membership"];

const LEGACY_MEMBERSHIP_REVOKED_RX_REASON =
  "Your membership was revoked. Contact customer care to ask for prescription access again.";

function isMembershipReason(reason: string): boolean {
  return (
    reason === MEMBERSHIP_DECLINED_RX_REASON ||
    reason === MEMBERSHIP_REVOKED_RX_REASON ||
    reason === LEGACY_MEMBERSHIP_REVOKED_RX_REASON
  );
}

/** Whether a declined license was closed by a membership decision rather than a staff review of the license. */
export function isMembershipClosure(review: ShopperLicense["review"]): boolean {
  return review.status === "declined" && (review.cause === "membership" || isMembershipReason(review.reason));
}

/** Whether a pending renewal was closed by a membership decision rather than a staff review. */
export function isHeldRenewal(license: ShopperLicense): boolean {
  return (
    license.renewal?.declined !== undefined &&
    license.renewal.declined !== null &&
    (license.renewal.declined.cause === "membership" || isMembershipReason(license.renewal.declined.reason))
  );
}

/** One state's prescription access as the shopper reads it. */
export type RxRowStatus =
  | "approved"
  | "renewing"
  | "renewal_declined"
  | "expiring"
  | "verified"
  | "in_review"
  | "expired"
  | "declined"
  | "revoked"
  | "closed"
  | "on_hold";

export type StepTone = "done" | "current" | "warning" | "danger" | "idle";

export const TONE_BADGE: Record<StepTone, "success" | "default" | "warning" | "danger" | "neutral"> = {
  done: "success",
  current: "default",
  warning: "warning",
  danger: "danger",
  idle: "neutral",
};

/** Each status's badge, in the order the step's counts list them. */
export const RX_ROW_BADGE: Record<RxRowStatus, { label: string; tone: StepTone }> = {
  approved: { label: "Approved", tone: "done" },
  renewing: { label: "Renewal in review", tone: "current" },
  renewal_declined: { label: "Renewal declined", tone: "warning" },
  expiring: { label: "Expires soon", tone: "warning" },
  verified: { label: "Verified", tone: "done" },
  in_review: { label: "In review", tone: "current" },
  expired: { label: "Expired", tone: "warning" },
  declined: { label: "Declined", tone: "danger" },
  revoked: { label: "Revoked", tone: "danger" },
  closed: { label: "Closed", tone: "idle" },
  on_hold: { label: "On hold", tone: "idle" },
};

/**
 * What the shopper can do about one state: correct a request in review, ask
 * again after a decline or revocation, send a renewed license once the
 * approval lapsed (`renew`), send a renewed license while a current approval
 * still runs (`renew_current`), update an unanswered renewal (`update_renewal`),
 * or resend after a declined renewal (`renew_again`).
 */
export type RxRowAction = "update" | "again" | "renew" | "renew_current" | "update_renewal" | "renew_again";

export type RxRow = {
  license: ShopperLicense;
  status: RxRowStatus;
  /** The sentence under the state name. */
  detail: string;
  /** Our team's note on a decline, revocation, or declined renewal. */
  reason: string | null;
  action: RxRowAction | null;
};

/**
 * One state's row on the membership page. When membership is declined, only
 * requests held by that decision read as On hold; verified, staff-declined,
 * expired, and revoked licenses stay truthful. A license verified before
 * membership is approved reads as Verified, not Approved, because it grants
 * nothing yet. A closure caused by a membership decision never shows as red.
 */
export function rxRow(license: ShopperLicense, membership: Membership, today: string): RxRow {
  const name = stateName(license.state);
  const row = (status: RxRowStatus, detail: string, action: RxRowAction | null = null): RxRow => ({
    license,
    status,
    detail,
    reason: null,
    action,
  });
  const { review, renewal } = license;
  if (membership === "declined") {
    if (review.status === "requested" || isMembershipClosure(review)) {
      return row("on_hold", "On hold while your membership is declined.");
    }
    if (review.status === "verified") {
      const until = formatDay(review.expiresOn);
      if (review.expiresOn < today) {
        if (isHeldRenewal(license)) {
          return row(
            "on_hold",
            `Your ${name} license expired ${until}. Your renewal request is on hold while your membership is declined.`,
          );
        }
        return row("expired", `Expired on ${until}. Reapply for membership to send a renewed license.`);
      }
      if (isHeldRenewal(license)) {
        return row(
          "verified",
          `${name} license verified until ${until}. Your renewal request is on hold while your membership is declined.`,
        );
      }
      return row("verified", `${name} license verified until ${until}. Reapply for membership to order prescription products.`);
    }
    if (review.status === "declined") {
      return {
        ...row("declined", `Declined on ${formatAt(review.at)}. Reapply for membership to request again.`),
        reason: review.reason,
      };
    }
    return {
      ...row("revoked", `Revoked on ${formatAt(review.at)}. Reapply for membership to request again.`),
      reason: review.reason,
    };
  }
  switch (review.status) {
    case "requested":
      return row(
        "in_review",
        `Requested on ${formatAt(review.at)}. We're verifying it with the ${name} board, ${TURNAROUND}.`,
        "update",
      );
    case "declined":
      if (isMembershipClosure(review)) {
        return row(
          "closed",
          `Closed on ${formatAt(review.at)} when your earlier membership was declined. You can ask for prescription access again anytime.`,
          "again",
        );
      }
      return {
        ...row("declined", `Declined on ${formatAt(review.at)}.`, "again"),
        reason: review.reason,
      };
    case "revoked":
      return {
        ...row("revoked", `Revoked on ${formatAt(review.at)}.`, "again"),
        reason: review.reason,
      };
    case "verified": {
      const until = formatDay(review.expiresOn);
      if (renewal && !renewal.declined) {
        if (review.expiresOn < today) {
          return row(
            "renewing",
            membership === "pending"
              ? `Your earlier ${name} license expired ${until}. We're reviewing the renewal you sent ${formatAt(renewal.at)}. Prescription access starts once your membership is approved and we verify this renewal.`
              : `Your ${name} approval expired ${until}. We're still reviewing the renewal you sent ${formatAt(renewal.at)}.`,
            "update_renewal",
          );
        }
        if (membership === "pending") {
          return row(
            "renewing",
            `Renewal in review, sent ${formatAt(renewal.at)}. Your ${name} license is verified until ${until}; prescription access starts once your membership is approved.`,
            "update_renewal",
          );
        }
        return row(
          "renewing",
          `Renewal in review, sent ${formatAt(renewal.at)}. Your approval continues until ${until}.`,
          "update_renewal",
        );
      }
      if (review.expiresOn < today) {
        if (renewal?.declined && !isHeldRenewal(license)) {
          return {
            ...row(
              "expired",
              membership === "pending"
                ? `Expired on ${until}. We could not verify the renewed license you sent ${formatAt(renewal.at)}. Send a new license — prescription access starts once your membership is approved and we verify it.`
                : `Expired on ${until}. We could not verify the renewed license you sent ${formatAt(renewal.at)}. Send a new license to order prescription products again.`,
              "renew",
            ),
            reason: renewal.declined.reason,
          };
        }
        return row(
          "expired",
          membership === "pending"
            ? `Expired on ${until}. Send your renewed license — prescription access starts once your membership is approved and we verify it.`
            : `Expired on ${until}. Send your renewed license to order prescription products again.`,
          "renew",
        );
      }
      const expiringSoon = review.expiresOn <= addDays(today, EXPIRING_DAYS);
      if (renewal?.declined && !isHeldRenewal(license)) {
        const sentOn = formatAt(renewal.at);
        return {
          ...row(
            "renewal_declined",
            membership === "pending"
              ? `Valid until ${until}. We could not verify the renewed license you sent ${sentOn}. Your ${name} license stays verified, and prescription access starts once your membership is approved.`
              : expiringSoon
                ? `Valid until ${until}. We could not verify the renewed license you sent ${sentOn} — send it again before then to keep ordering prescription products.`
                : `Valid until ${until}. We could not verify the renewed license you sent ${sentOn}. Your current approval is unaffected.`,
            "renew_again",
          ),
          reason: renewal.declined.reason,
        };
      }
      if (membership === "pending") {
        return row(
          "verified",
          `${name} license verified. You can order prescription products for delivery to ${name} once your membership is approved. Valid until ${until}.`,
        );
      }
      if (expiringSoon) {
        return row(
          "expiring",
          `Valid until ${until}. Send your renewed license before then to keep ordering prescription products.`,
          "renew_current",
        );
      }
      return row("approved", `Valid until ${until}. You can order prescription products for delivery to ${name}.`, "renew_current");
    }
  }
}

const TONE_PRIORITY: ReadonlyArray<StepTone> = ["danger", "warning", "current", "done", "idle"];
const STATUS_ORDER = Object.keys(RX_ROW_BADGE) as RxRowStatus[];
/** Lower comes first: the tone that most needs the shopper, then the badge order. */
const urgency = (status: RxRowStatus) =>
  TONE_PRIORITY.indexOf(RX_ROW_BADGE[status].tone) * STATUS_ORDER.length + STATUS_ORDER.indexOf(status);

/** Every state's row, the ones that need the shopper first. */
export function rxRows(licenses: ReadonlyArray<ShopperLicense>, membership: Membership, today: string): RxRow[] {
  return licenses
    .map((license) => rxRow(license, membership, today))
    .sort((a, b) => urgency(a.status) - urgency(b.status));
}

/**
 * The prescription step at a glance. Its tone is the most urgent row's, so a
 * state that needs the shopper never hides behind one in review. With two or
 * more states the label counts them, most urgent first, such as
 * "1 revoked · 1 in review".
 */
export function rxSummary(rows: ReadonlyArray<RxRow>, todo: RxStanding["todo"]): { tone: StepTone; label: string } {
  if (rows.length === 0) {
    return todo === "add_license" ? { tone: "warning", label: "License needed" } : { tone: "idle", label: "Not requested" };
  }
  const statuses = [...new Set(rows.map((row) => row.status))].sort((a, b) => urgency(a) - urgency(b));
  const { tone } = RX_ROW_BADGE[statuses[0]];
  if (statuses.length === 1 && (rows.length === 1 || statuses[0] === "on_hold")) {
    return { tone, label: RX_ROW_BADGE[statuses[0]].label };
  }
  const counts = statuses.map(
    (status) => `${rows.filter((row) => row.status === status).length} ${RX_ROW_BADGE[status].label.toLowerCase()}`,
  );
  return { tone, label: counts.join(" · ") };
}

/**
 * What the practice form shows for prescription access. A request or approval
 * on file shows read-only, with the membership page to manage it. Otherwise
 * the form asks. On reapply with held requests (closed by membership decline),
 * `held` lists them newest first without showing a red Declined card, and
 * `resume` starts "Yes" selected.
 */
export type SignupRxPrompt =
  | { kind: "on_file"; rows: RxRow[]; held: ShopperLicense[] }
  | { kind: "ask"; previous: RxRow | null; held: ShopperLicense[]; resume: boolean };

/** A request in review or an approval that still runs. Neither takes a new request. */
const OPEN_STATUSES: ReadonlySet<RxRowStatus> = new Set([
  "in_review",
  "verified",
  "approved",
  "renewing",
  "renewal_declined",
  "expiring",
]);

export function signupRxPrompt(
  licenses: ReadonlyArray<ShopperLicense>,
  membership: Membership,
  today: string,
): SignupRxPrompt {
  // Reapplying puts the membership back in review, so a declined practice reads its licenses as a pending one would.
  const rows = rxRows(licenses, membership === "declined" ? "pending" : membership, today);
  const held =
    membership === "declined"
      ? [...licenses]
          .filter((license) => isMembershipClosure(license.review) || isHeldRenewal(license))
          .sort(
            (a, b) =>
              Number(isHeldRenewal(a)) - Number(isHeldRenewal(b)) ||
              b.review.at - a.review.at ||
              a.state.localeCompare(b.state),
          )
      : [];
  const open = rows.filter((row) => OPEN_STATUSES.has(row.status));
  const hasOrdinaryHeld = held.some((license) => !isHeldRenewal(license));
  if (open.length > 0 || (held.length > 0 && !hasOrdinaryHeld)) {
    return { kind: "on_file", rows: open, held };
  }
  if (held.length > 0) return { kind: "ask", previous: null, held, resume: true };
  const nonSystem = rows.filter((row) => row.status !== "closed");
  const [previous] = [...nonSystem].sort((a, b) => b.license.review.at - a.license.review.at);
  return { kind: "ask", previous: previous ?? null, held: [], resume: false };
}

/** Where a notice about prescription access lands on the membership page: the whole step, or one state's row. */
export const RX_STEP_ID = "prescription-access";
export const rxRowId = (state: string) => `rx-${state}`;

/** A link to the row for one state, or to the whole step when a notice covers several. */
function rxLink(states: ReadonlyArray<string>): string {
  return `/account/practice#${states.length === 1 ? rxRowId(states[0]) : RX_STEP_ID}`;
}

/** A prompt about prescription access on account pages other than the membership page. */
export type RxNotice = { tone: "info" | "warning"; text: string; action: string; href: string };

export function listStates(states: ReadonlyArray<string>): string {
  const names = states.map(stateName);
  return names.length <= 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")}, and ${names.at(-1)}`;
}

/**
 * What an approved member should know about prescription access, most urgent
 * first. Each notice links to the row it is about on the membership page.
 */
export function rxNotices(standing: RxStanding, today: string): RxNotice[] {
  const closed = (status: "declined" | "revoked"): RxNotice[] => {
    const states = standing.closed
      .filter((row) => row.status === status && row.cause !== "membership")
      .map((row) => row.state);
    return states.length > 0
      ? [
          {
            tone: "warning",
            text: `Prescription access for ${listStates(states)} was ${status}.`,
            action: "See why and request again",
            href: rxLink(states),
          },
        ]
      : [];
  };
  const renew = "Send your renewed license";
  const soon = addDays(today, EXPIRING_DAYS);
  const renewing = new Set(standing.renewing);
  const renewalDeclined = new Set(standing.renewalDeclined ?? []);
  const expiryByState = new Map(standing.approved.map((row) => [row.state, row.expiresOn]));
  const expiredByState = new Map(standing.expired.map((row) => [row.state, row.expiresOn]));
  return [
    ...closed("revoked"),
    ...closed("declined"),
    ...standing.expired
      .filter(({ state }) => !renewing.has(state))
      .map(
        ({ state, expiresOn }): RxNotice => ({
          tone: "warning",
          text: `Your ${stateName(state)} approval expired ${formatDay(expiresOn)}.`,
          action: renew,
          href: rxLink([state]),
        }),
      ),
    ...(standing.renewalDeclined ?? []).map((state): RxNotice => {
      const expiresOn = expiryByState.get(state);
      const continues = expiresOn ? ` Your current approval runs until ${formatDay(expiresOn)}.` : "";
      return {
        tone: "warning",
        text: `We could not verify your renewed ${stateName(state)} license.${continues}`,
        action: "See why and send again",
        href: rxLink([state]),
      };
    }),
    ...standing.approved
      .filter(({ state, expiresOn }) => expiresOn <= soon && !renewing.has(state) && !renewalDeclined.has(state))
      .map(
        ({ state, expiresOn }): RxNotice => ({
          tone: "warning",
          text: `Your ${stateName(state)} approval expires ${formatDay(expiresOn)}.`,
          action: renew,
          href: rxLink([state]),
        }),
      ),
    ...standing.renewing.map((state): RxNotice => {
      const expiresOn = expiryByState.get(state);
      const expiredOn = expiredByState.get(state);
      const text = expiredOn
        ? `Your ${stateName(state)} approval expired ${formatDay(expiredOn)}. We're still reviewing your renewal.`
        : `We're checking your renewed ${stateName(state)} license.${expiresOn ? ` Your approval continues until ${formatDay(expiresOn)}.` : ""}`;
      return {
        tone: expiredOn ? "warning" : "info",
        text,
        action: "Track it",
        href: rxLink([state]),
      };
    }),
    ...(standing.requested.length > 0
      ? [
          {
            tone: "info" as const,
            text: `We're verifying your ${listStates(standing.requested)} ${standing.requested.length === 1 ? "license" : "licenses"}.`,
            action: "Track it",
            href: rxLink(standing.requested),
          },
        ]
      : []),
  ];
}
